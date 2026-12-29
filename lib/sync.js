// The daily jobs (run by Vercel Cron through /api/cron/daily). Each writes a state file and an aggregate snapshot to the store.
// Snapshots hold counts, rates and labels only; deal and listing IDs stay in the private state file.
import { runEndpoint } from './posthog';
import { AFTER_BIDS, OFFER_ACCEPTED, PREP_PIPELINE, RecordBudget, SIN_ORDER, STAGES, dealIdForListing, dealsByIds, stageCount } from './pipedrive';
import { openSellerFunnelTickets } from './notion';
import { readState, storeConfigured, writeState } from './store';
import { errText, log } from './log';

const DAY = 86400000;
const KEEP_DAYS = 70; // listings older than this leave the state file
const FOLLOW_DAYS = 45; // open deals are re-checked for this long after M2
const MATCH_TRIES = 2; // a listing with no deal is retried on this many runs
const MAX_SEARCHES = 400; // per run, so the first backfill spreads over a few days
const SIN_IDS = SIN_ORDER;

const iso = (t) => new Date(t).toISOString();
// Monday of the week (Europe/Berlin is close enough at day level for weekly buckets).
function weekOf(t) {
  const x = new Date(new Date(t).toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

function applyDeal(entry, deal, now) {
  entry.deal = deal.id;
  entry.pipeline = deal.pipeline_id;
  entry.stage = deal.stage_id;
  entry.status = deal.status;
  entry.stageAt = deal.stage_change_time || null;
  entry.wonAt = deal.won_time || null;
  entry.checked = iso(now);
  const seen = new Set(entry.seen || []);
  seen.add(deal.stage_id);
  entry.seen = [...seen];
  if (deal.pipeline_id === PREP_PIPELINE || AFTER_BIDS.includes(deal.stage_id) || deal.status === 'won') entry.prep = true;
  if (SIN_IDS.includes(deal.stage_id)) entry.sin = true;
  if (AFTER_BIDS.includes(deal.stage_id) || deal.status === 'won') entry.bids = true;
  if (OFFER_ACCEPTED.includes(deal.stage_id) || deal.status === 'won') entry.accepted = true;
}

export async function syncPipedrive(now = new Date()) {
  // Without a store nothing can be saved: stop before spending any Pipedrive quota.
  if (!storeConfigured()) throw new Error('No snapshot store: connect a private Vercel Blob store to this project (BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN), then redeploy. No Pipedrive records were read.');
  const limit = Math.min(950, Number(process.env.PIPEDRIVE_DAILY_RECORD_BUDGET) || 900);
  const budget = new RecordBudget(limit);
  const loaded = await readState('pipedrive-state.json');
  const state = loaded || { version: 1, lastRun: null, tracked: {}, stageHistory: [] };
  const notes = [];
  // Counts for the logs and the run report. No listing or deal IDs.
  const stats = { stateFound: Boolean(loaded), lastRun: state.lastRun, trackedBefore: Object.keys(state.tracked).length };
  log('pipedrive.start', { ...stats, budget: limit });

  try {
    // 1. Stage counts (no records read).
    const counts = {};
    for (const id of [...SIN_IDS, STAGES.bids, STAGES.sif]) counts[id] = await stageCount(id, budget);
    const today = iso(now).slice(0, 10);
    state.stageHistory = state.stageHistory.filter((h) => h.date !== today).concat([{ date: today, counts }]).slice(-120);
    log('pipedrive.stage_counts', { counts });

    // 2. New M2 listings from PostHog.
    const listings = await runEndpoint('seller_os_listing_conversions');
    let added = 0, noId = 0, aged = 0;
    for (const l of listings) {
      if (!l.listing_id) { noId += 1; continue; }
      if (state.tracked[l.listing_id]) continue;
      state.tracked[l.listing_id] = { m2: iso(l.m2_at), val: l.valuation_at ? iso(l.valuation_at) : null, deal: null, tries: 0 };
      added += 1;
    }
    for (const [k, e] of Object.entries(state.tracked)) if (now - new Date(e.m2) > KEEP_DAYS * DAY) { delete state.tracked[k]; aged += 1; }
    Object.assign(stats, { endpointRows: listings.length, newListings: added, rowsWithoutListingId: noId, agedOut: aged });
    log('pipedrive.listings', { endpointRows: listings.length, newListings: added, rowsWithoutListingId: noId, agedOut: aged, tracked: Object.keys(state.tracked).length });

    const entries = Object.entries(state.tracked);
    const isOpen = (e) => e.deal && e.status !== 'won' && e.status !== 'lost' && now - new Date(e.m2) < FOLLOW_DAYS * DAY;

    // 3. Re-check deals we already follow, only those changed since the last run.
    const follow = entries.filter(([, e]) => isOpen(e) && e.checked).map(([, e]) => e);
    let updated = 0;
    for (let i = 0; i < follow.length; i += 100) {
      const chunk = follow.slice(i, i + 100);
      try {
        const deals = await dealsByIds(chunk.map((e) => e.deal), state.lastRun, budget);
        const byId = Object.fromEntries(deals.map((d) => [d.id, d]));
        chunk.forEach((e) => { if (byId[e.deal]) { applyDeal(e, byId[e.deal], now); updated += 1; } });
      } catch (err) {
        if (err.message !== 'budget') throw err;
        notes.push('Record budget reached while re-checking deals.');
        break;
      }
    }
    Object.assign(stats, { followed: follow.length, followedChanged: updated });
    log('pipedrive.recheck', { followed: follow.length, changedSinceLastRun: updated, recordsUsed: budget.used });

    // 4. Match new listings to deals, newest first, while the budget lasts (this also backfills the first weeks).
    const pending = entries.filter(([, e]) => !e.deal && e.tries < MATCH_TRIES).sort((a, b) => (a[1].m2 < b[1].m2 ? 1 : -1));
    // Keep enough budget to read every matched deal afterwards (1 record each).
    let toRead = Object.values(state.tracked).filter((e) => e.deal && !e.checked).length, searches = 0, matched = 0, noDeal = 0, searchErrors = 0, streak = 0;
    for (const [lid, e] of pending) {
      if (searches >= MAX_SEARCHES) { notes.push('Search limit for today reached; the remaining listings are matched tomorrow.'); break; }
      if (budget.left() < toRead + 4) { notes.push('Record budget reached while matching listings; the rest follow tomorrow.'); break; }
      try {
        e.tries += 1;
        searches += 1;
        const id = await dealIdForListing(lid, budget);
        streak = 0;
        if (id) { e.deal = id; toRead += 1; matched += 1; } else noDeal += 1;
      } catch (err) {
        e.tries -= 1;
        if (err.message === 'budget') break;
        // One failed search no longer stops the run; five in a row do (Pipedrive is down or refusing us).
        searchErrors += 1;
        streak += 1;
        if (searchErrors <= 3) log('pipedrive.search_error', { error: errText(err) }, 'warn');
        if (streak >= 5) { notes.push('Stopped matching after 5 failed searches in a row: ' + errText(err)); break; }
      }
    }
    const gaveUp = Object.values(state.tracked).filter((e) => !e.deal && e.tries >= MATCH_TRIES).length;
    Object.assign(stats, { pending: pending.length, searches, matched, noDeal, searchErrors, givenUpNoDeal: gaveUp });
    log('pipedrive.match', { pending: pending.length, searches, matched, noDeal, searchErrors, givenUpNoDeal: gaveUp, recordsUsed: budget.used });

    // Read every matched deal not read yet (today's matches, plus any a budget stop left for today).
    const unread = Object.values(state.tracked).filter((e) => e.deal && !e.checked);
    let read = 0;
    for (let i = 0; i < unread.length; i += 100) {
      const chunk = unread.slice(i, i + 100);
      try {
        const deals = await dealsByIds(chunk.map((e) => e.deal), null, budget);
        const byId = Object.fromEntries(deals.map((d) => [d.id, d]));
        chunk.forEach((e) => { if (byId[e.deal]) { applyDeal(e, byId[e.deal], now); read += 1; } });
      } catch (err) {
        if (err.message !== 'budget') throw err;
        notes.push('Record budget reached before every new match was read; they are read tomorrow.');
        break;
      }
    }
    Object.assign(stats, { toRead: unread.length, read });
    log('pipedrive.read', { toRead: unread.length, read, missing: unread.length - read, recordsUsed: budget.used });
  } catch (err) {
    stats.error = errText(err);
    log('pipedrive.failed', { error: stats.error, recordsUsed: budget.used, requests: budget.requests }, 'error');
  } finally {
    // Save what this run learned even when a step failed, so the next run picks up from here instead of starting over.
    state.lastRun = iso(now);
    await writeState('pipedrive-state.json', state);
    const snapshot = shapePipedriveState(state, now, { used: budget.used, limit, requests: budget.requests, notes });
    await writeState('pipedrive.json', snapshot);
    Object.assign(stats, { coverage: snapshot.coverage, notes });
    log('pipedrive.saved', { coverage: snapshot.coverage, recordsUsed: budget.used, requests: budget.requests, notes });
  }
  if (stats.error) throw Object.assign(new Error(stats.error), { stats });
  return { recordsRead: budget.used, requests: budget.requests, notes, tracked: Object.keys(state.tracked).length, stats };
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Aggregates only. Weeks are by valuation week (Monday), last 9.
export function shapePipedriveState(state, now, budgetInfo) {
  const entries = Object.values(state.tracked);
  const weeks = [];
  for (let k = 8; k >= 0; k--) weeks.push(weekOf(now.getTime() - k * 7 * DAY));
  const byWeek = Object.fromEntries(weeks.map((w) => [w, { week: w, m2: 0, attempted: 0, matched: 0, prep: 0, sin: 0, bids: 0, accepted: 0, won: 0, won14: 0 }]));
  for (const e of entries) {
    const w = byWeek[weekOf(e.val || e.m2)];
    if (!w) continue;
    w.m2 += 1;
    if (e.deal || e.tries >= 1) w.attempted += 1;
    if (!e.deal || !e.checked) continue;
    w.matched += 1;
    if (e.prep) w.prep += 1;
    if (e.sin) w.sin += 1;
    if (e.bids) w.bids += 1;
    if (e.accepted) w.accepted += 1;
    if (e.status === 'won') {
      w.won += 1;
      if (e.wonAt && e.val && new Date(e.wonAt) - new Date(e.val) <= 14 * DAY) w.won14 += 1;
    }
  }
  const out = weeks.map((w) => {
    const x = byWeek[w];
    const start = new Date(w + 'T00:00:00Z');
    // inWindow: every M2 of this valuation week falls inside the 63 days the PostHog endpoint returns.
    return Object.assign(x, { coverage: x.m2 ? x.attempted / x.m2 : 0, complete14: now - start >= 21 * DAY, inWindow: now - start <= 63 * DAY });
  });
  // Waiting in Seller Info Needed, for followed deals sitting there now.
  const sinWait = {};
  for (const id of SIN_IDS) {
    const days = entries.filter((e) => e.stage === id && e.status === 'open' && e.stageAt).map((e) => (now - new Date(e.stageAt)) / DAY);
    sinWait[id] = { followed: days.length, medianDays: median(days), over7: days.filter((x) => x >= 7).length };
  }
  const latest = state.stageHistory[state.stageHistory.length - 1];
  return {
    generatedAt: iso(now),
    budget: budgetInfo,
    coverage: { listings: entries.length, matched: entries.filter((e) => e.deal).length, waiting: entries.filter((e) => !e.deal && e.tries < MATCH_TRIES).length },
    stageCounts: latest ? latest.counts : {},
    stageNames: STAGES.sin,
    stageOrder: SIN_ORDER,
    stageHistory: state.stageHistory.slice(-63),
    sinWait,
    weeks: out,
  };
}

export async function syncNotion(now = new Date()) {
  const items = await openSellerFunnelTickets();
  await writeState('notion.json', { generatedAt: iso(now), items });
  log('notion.saved', { tickets: items.length });
  return { tickets: items.length };
}
