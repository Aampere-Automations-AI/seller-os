// Daily insight logging (step 3). Rules turn the day's snapshot into candidate insights; each has a stable fingerprint
// (what it is about, never today's number) so the same insight is updated, not filed twice. See "Insight logging" in CLAUDE.md.
// Seller OS never changes Status or PM Notes, except reopening a Dismissed insight that got clearly worse.
import { readState, writeState } from './store';

// Local runs without a Notion token: a file-backed stand-in for the Insights Repository (SOS_STATE_DIR/fake-insights.json).
async function fakeNotion(path, method, body) {
  const db = (await readState('fake-insights.json')) || { pages: [], seq: 0 };
  const matches = (pg, f) => {
    if (!f) return true;
    if (f.or) return f.or.some((x) => matches(pg, x));
    if (f.and) return f.and.every((x) => matches(pg, x));
    const v = pg.properties[f.property];
    return f.select ? v && v.select && v.select.name === f.select.equals : true;
  };
  // Store properties the way the API returns them (text runs carry plain_text).
  const norm = (props) => {
    Object.values(props).forEach((v) => ['title', 'rich_text'].forEach((k) => { if (v[k]) v[k] = v[k].map((t) => ({ ...t, plain_text: t.text.content })); }));
    return props;
  };
  if (body && body.properties) norm(body.properties);
  if (path.endsWith('/query')) return { results: db.pages.filter((pg) => matches(pg, body.filter)), has_more: false };
  if (method === 'POST' && path === '/pages') {
    db.seq += 1;
    const pg = { id: 'fake-' + db.seq, url: 'https://www.notion.so/fake-' + db.seq, last_edited_time: new Date().toISOString(), properties: body.properties };
    pg.properties['Times Seen'] = body.properties['Times Seen'] || { number: 0 };
    db.pages.push(pg);
    await writeState('fake-insights.json', db);
    return pg;
  }
  const pg = db.pages.find((x) => path === '/pages/' + x.id);
  Object.assign(pg.properties, body.properties);
  pg.last_edited_time = new Date().toISOString();
  await writeState('fake-insights.json', db);
  return pg;
}

const NOTION_VERSION = '2025-09-03';
const MAX_NEW_PER_DAY = 5;
const STALE_DAYS = 14;
const REOPEN_FACTOR = 1.25; // a dismissed insight reopens once its value is 25% worse than when it was dismissed
const MIN_N = 30; // smallest group a step or segment loss is judged on
const DAY = 86400000;

const r1 = (x) => Math.round(x * 10) / 10;
const pct = (x) => `${r1(x)}%`;
const fmt = (n) => Math.round(n).toLocaleString('en-US');

function lossesFor(form, def) {
  const rows = def.rows;
  const out = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    if (a.n < MIN_N) continue;
    const loss = Math.max(0, 1 - b.n / a.n);
    const segs = {};
    Object.keys(def.segs).forEach((dim) => {
      segs[dim] = def.segs[dim].map((name, j) => {
        const na = a.seg[dim] ? a.seg[dim][j] : 0, nb = b.seg[dim] ? b.seg[dim][j] : 0;
        return { name, n: na, loss: na >= MIN_N ? Math.max(0, 1 - nb / na) : null };
      });
    });
    out.push({ form, i, label: a.label, event: a.event, next: b.label, n: a.n, loss, lost: a.n - b.n, segs });
  }
  return out;
}

function ticketFor(tickets, words) {
  if (!tickets) return null;
  // Whole words only, so "vin" does not match "having".
  const re = (w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const t = tickets.find((x) => words.some((w) => re(w).test(x.title || '')));
  return t ? { id: t.id, title: t.title, url: t.url, priority: t.priority } : null;
}

const STEP_WORDS = {
  exterior_photos_view: ['photo'], interior_photos_view: ['photo'], photo_upload_instructions_view: ['photo'],
  registration_document_photos_view: ['registration document', 'reg doc', 'photo'], registration_date_view: ['registration date'],
  vin_view: ['vin', 'fin', 'vehicle selection', 'identification'], vehicle_confirmed_view: ['vehicle card', 'vehicle selection', 'identification'],
  contact_information_view: ['contact'], car_documents_view: ['document', 'serviceheft', 'service history'], equipments_view: ['equipment'],
  mileage_view: ['mileage'], seller_type_view: ['seller type', 'dealer', 'gewerblich'], car_ownership_view: ['ownership', 'finanz'],
};

// Candidate insights from the snapshot built by lib/snapshot.js (+ Notion tickets for "related ticket").
export function detectInsights(snap, tickets) {
  const out = [];
  const P = snap.posthog, PD = snap.pipedrive;
  if (P) {
    const TW = P.thisWeek, W = P.weekly, alert = (P.alerts || [])[0];
    if (alert) {
      out.push({
        fingerprint: '2a|valuation_shown|tracking', branch: '2a', km: ['KM1', 'KM2'], category: ['Reliability'], priority: 'High', confidence: 'High', impact: 1e9, value: TW.m1RateAvg - TW.m1Rate,
        title: 'valuation_shown is under-firing: M1 numbers read low',
        details: alert.text, evidence: `M1 CR this week ${pct(TW.m1Rate)} vs ${pct(TW.m1RateAvg)} on 8-week average.`,
        recommendation: 'Ask dev to check the valuation_shown event on the valuation page. Until fixed, read M1 CR, Key Metric 1 and the retention pool as floors.',
        payload: { big: pct(TW.m1Rate), bigCap: 'M1 CR this week, against ' + pct(TW.m1RateAvg) + ' on average', change: 'Tracking, not a real drop', bad: true,
          trendTitle: 'M1 CR, weekly', unit: '%', trend: W.m1Rate, breakTitle: '', breakdown: [], how: 'PostHog: registration_date_view → valuation_shown, same person, same week', ticket: null },
      });
    }
    // Biggest step loss per form, plus the segment that loses clearly more than everyone.
    [['m1', '2a', 'M1'], ['m2', '2b', 'M2']].forEach(([form, branch, name]) => {
      if (!P[form]) return;
      const losses = lossesFor(form, P[form]).filter((l) => !(alert && l.event === 'contact_information_view'));
      const worst = losses.slice().sort((a, b) => b.lost - a.lost)[0];
      if (!worst || worst.loss < 0.15) return;
      const dev = worst.segs.device || [];
      const step = worst.event.replace(/_view$/, '');
      const ticket = ticketFor(tickets, STEP_WORDS[worst.event] || [step.replace(/_/g, ' ')]);
      out.push({
        fingerprint: `${branch}|${step}|loss`, branch, km: ['KM1'], category: ['Funnel Drop-off'], priority: worst.loss >= 0.3 ? 'High' : 'Medium', confidence: 'High',
        impact: worst.lost, value: worst.loss * 100,
        title: `${worst.label} loses ${Math.round(worst.loss * 100)}% of ${name} sellers`,
        details: `${worst.label} is the biggest ${name} loss in the last 7 days: ${fmt(worst.lost)} of ${fmt(worst.n)} sellers who reach it do not get to ${worst.next.toLowerCase()}.`,
        evidence: `Last 7 days: ${fmt(worst.n)} reached ${worst.label.toLowerCase()}, ${fmt(worst.n - worst.lost)} reached ${worst.next.toLowerCase()}. By device: ` + dev.filter((s) => s.loss != null).map((s) => `${s.name} ${Math.round(s.loss * 100)}%`).join(', ') + '.',
        recommendation: ticket ? `Check whether ticket AA-${ticket.id} "${ticket.title}" addresses this step, and size it against ${fmt(worst.lost)} sellers lost a week.` : `Watch a few session recordings of sellers leaving at ${worst.label.toLowerCase()} and file a ticket for the main cause.`,
        payload: { big: pct(worst.loss * 100), bigCap: `of sellers who reach ${worst.label.toLowerCase()} leave there, last 7 days`, change: `${fmt(worst.lost)} sellers lost this week`, bad: true,
          trendTitle: `${name} CR, weekly`, unit: '%', trend: form === 'm1' ? W.m1Rate : W.m2Rate,
          breakTitle: `Lost at ${worst.label.toLowerCase()}, by device`, bunit: '%', breakdown: dev.filter((s) => s.loss != null).map((s) => [s.name, r1(s.loss * 100)]),
          how: `PostHog: ${worst.event} → next step, unique persons, last 7 days`, ticket },
      });
      // Segment insights: a device or browser losing 1.3x the step average with enough sellers.
      losses.forEach((l) => {
        ['device', 'browser'].forEach((dim) => {
          (l.segs[dim] || []).forEach((sg) => {
            if (sg.loss == null || sg.name === 'Other' || l.loss < 0.1 || sg.loss < l.loss * 1.3 || sg.n < 50) return;
            const lostExtra = sg.n * (sg.loss - l.loss);
            if (lostExtra < 10) return;
            const stp = l.event.replace(/_view$/, '');
            out.push({
              fingerprint: `${branch}|${stp}|loss|${dim}=${sg.name.toLowerCase().replace(/\s+/g, '_')}`, branch, km: ['KM1'], category: ['Funnel Drop-off', 'UX'], priority: 'Medium', confidence: sg.n >= 100 ? 'High' : 'Medium',
              impact: lostExtra, value: sg.loss * 100,
              title: `${sg.name} sellers drop at ${l.label.toLowerCase()} (${Math.round(sg.loss * 100)}% vs ${Math.round(l.loss * 100)}%)`,
              details: `${sg.name} sellers lose ${Math.round(sg.loss * 100)}% at ${l.label.toLowerCase()} in ${name}, against ${Math.round(l.loss * 100)}% for everyone, last 7 days. That is about ${fmt(lostExtra)} extra sellers lost a week.`,
              evidence: `${fmt(sg.n)} ${sg.name} sellers reached ${l.label.toLowerCase()}; step loss ${pct(sg.loss * 100)} vs ${pct(l.loss * 100)} overall.`,
              recommendation: `Test ${l.label.toLowerCase()} on ${sg.name} and check PostHog exceptions for that step.`,
              payload: { big: pct(sg.loss * 100), bigCap: `of ${sg.name} sellers leave at ${l.label.toLowerCase()}`, change: `${pct(l.loss * 100)} for everyone`, bad: true,
                trendTitle: '', unit: '%', trend: [], breakTitle: `Lost at ${l.label.toLowerCase()}, by ${dim}`, bunit: '%',
                breakdown: l.segs[dim].filter((s) => s.loss != null).map((s) => [s.name, r1(s.loss * 100)]), how: `PostHog: ${l.event}, split by $${dim === 'device' ? 'device_type' : 'browser'}, last 7 days`, ticket: null },
            });
          });
        });
      });
    });
    // M2 CR well below its 8-week average.
    if (TW.m2Rate != null && TW.m2RateAvg != null && TW.m2RateAvg - TW.m2Rate >= 3) {
      out.push({
        fingerprint: '2b|m2_cr|drop', branch: '2b', km: ['KM1'], category: ['Conversion'], priority: 'Medium', confidence: 'Medium', impact: (TW.m2RateAvg - TW.m2Rate) * 5, value: TW.m2RateAvg - TW.m2Rate,
        title: `M2 conversion is ${r1(TW.m2RateAvg - TW.m2Rate)} pts below average`,
        details: `M2 CR is ${pct(TW.m2Rate)} this week so far, against ${pct(TW.m2RateAvg)} over the last 8 weeks.`,
        evidence: `Weekly M2 CR, last 9 weeks: ${W.m2Rate.map((x) => (x == null ? '–' : x)).join(', ')}.`,
        recommendation: 'Check the M2 step table for the step that moved, and any M2 release this week.',
        payload: { big: pct(TW.m2Rate), bigCap: 'M2 CR this week so far', change: `▼ ${r1(TW.m2RateAvg - TW.m2Rate)} pts vs 8-week average`, bad: true, trendTitle: 'M2 CR, weekly', unit: '%', trend: W.m2Rate, breakTitle: '', breakdown: [], how: 'PostHog: car_ownership_view → full_conversion, same person, same week', ticket: null },
      });
    }
    // Landing page → Seller Funnel rate drop.
    if (TW.lpRate != null && TW.lpRateAvg != null && TW.lpRateAvg - TW.lpRate >= 2) {
      out.push({
        fingerprint: '1a|lp_to_sf|drop', branch: '1a', km: ['KM1'], category: ['Conversion', 'Growth'], priority: 'Medium', confidence: 'Medium', impact: (TW.lpRateAvg - TW.lpRate) * 20, value: TW.lpRateAvg - TW.lpRate,
        title: `Fewer landing-page visitors start the funnel (${pct(TW.lpRate)})`,
        details: `${pct(TW.lpRate)} of landing-page visitors start the Seller Funnel this week, against ${pct(TW.lpRateAvg)} on average.`,
        evidence: `Weekly LP → SF rate: ${W.lpRate.map((x) => (x == null ? '–' : x)).join(', ')}.`,
        recommendation: 'Check which landing pages and campaigns lost their start rate this week.',
        payload: { big: pct(TW.lpRate), bigCap: 'of landing-page visitors start the funnel', change: `▼ ${r1(TW.lpRateAvg - TW.lpRate)} pts vs average`, bad: true, trendTitle: 'LP → SF rate, weekly', unit: '%', trend: W.lpRate, breakTitle: '', breakdown: [], how: 'PostHog: $pageview on aampere.com and country_view, same person, same week', ticket: null },
      });
    }
    // WhatsApp lane has no tracking yet.
    if (W.sfWa && W.sfWa.every((x) => !x)) {
      out.push({
        fingerprint: '1b|whatsapp|untracked', branch: '1b', km: ['KM1'], category: ['Reliability'], priority: 'Low', confidence: 'High', impact: 1, value: 1,
        title: 'WhatsApp starts are not tracked yet',
        details: 'No Seller Funnel start carries a WhatsApp source, so the advertorial → WhatsApp lane (1b) stays empty and its sellers count as other channels.',
        evidence: 'country_view with utm_source containing "whatsapp": 0 in each of the last 9 weeks.',
        recommendation: 'Add a click event on the WhatsApp button and pass a campaign tag through to the funnel link and to Pipedrive.',
        payload: { big: '0', bigCap: 'funnel starts tagged WhatsApp, last 9 weeks', change: '', bad: false, trendTitle: '', unit: '', trend: [], breakTitle: '', breakdown: [], how: 'PostHog: country_view, utm_source', ticket: null },
      });
    }
    // SIF sellers come back more reliably than the 7-day pool.
    const R = P.retention;
    if (R.sifBack.rate != null && R.back90.rate != null && R.sifBack.base >= 50 && R.sifBack.rate >= R.back90.rate * 1.2) {
      out.push({
        fingerprint: '3a|sif_vs_pool|return', branch: '3a', km: ['KM2'], category: ['Retention'], priority: 'Low', confidence: 'Medium', impact: 5, value: R.sifBack.rate - R.back90.rate,
        title: 'Sell-In-Future sellers come back more often than abandoned ones',
        details: `${pct(R.sifBack.rate)} of SIF sellers come back near their planned date, against ${pct(R.back90.rate)} of the 7-day pool within 90 days.`,
        evidence: `SIF base ${fmt(R.sifBack.base)}; 7-day pool base ${fmt(R.back90.base)}.`,
        recommendation: 'Offer "sell later" more visibly to sellers who leave after the valuation, and time reminders to the planned date.',
        payload: { big: pct(R.sifBack.rate), bigCap: 'of SIF sellers back near their planned date', change: `vs ${pct(R.back90.rate)} of abandoned sellers within 90 days`, bad: false,
          trendTitle: 'Abandoned sellers back within 30 days, by cohort month', unit: '%', trend: (P.mosaic || []).map((m) => m.cells[0]).filter((x) => x != null), trendLabels: (P.mosaic || []).filter((m) => m.cells[0] != null).map((m) => m.label.slice(0, 3)),
          breakTitle: 'Who comes back', bunit: '%', breakdown: [['SIF, near their date', R.sifBack.rate], ['Abandoned, 90 days', R.back90.rate], ['Abandoned, 30 days', R.back30.rate]], how: 'PostHog person ID; sell_when_date on valuation_remind_later', ticket: null },
      });
    }
  }
  if (PD) {
    const over = PD.sin.filter((s) => (s.over7 || 0) > 0).sort((a, b) => b.over7 - a.over7)[0];
    if (over && over.over7 >= 5) {
      const ticket = ticketFor(tickets, ['seller info', 'reg doc', 'registration document', 'serviceheft', 'carvertical', 'prep pipe']);
      out.push({
        fingerprint: `4|sin|waiting|stage=${over.id}`, branch: '4', km: ['KM1'], category: ['CX / Sales', 'Funnel Drop-off'], priority: over.over7 >= 20 ? 'High' : 'Medium', confidence: 'Medium',
        impact: over.over7 * 2, value: over.over7,
        title: `${over.over7} deals wait 7+ days at ${over.name.toLowerCase()}`,
        details: `${fmt(PD.sinTotal)} deals sit in Seller Info Needed right now. ${over.name} holds the most long waits: ${over.over7} followed deals have been there for 7 days or more (median ${over.medianDays != null ? r1(over.medianDays) : '–'} days).`,
        evidence: PD.sin.map((s) => `${s.name}: ${s.open ?? '–'} open, ${s.over7 || 0} waiting 7+ days`).join('; ') + '.',
        recommendation: `Ask Sales Ops what blocks ${over.name.toLowerCase()}, and whether an automatic reminder to the seller would help.`,
        payload: { big: fmt(over.over7), bigCap: `deals waiting 7+ days at ${over.name.toLowerCase()}`, change: `${fmt(PD.sinTotal)} in Seller Info Needed now`, bad: true,
          trendTitle: 'In Seller Info Needed, by day', unit: '', trend: (PD.sinHistory || []).map((h) => h.n), trendLabels: (PD.sinHistory || []).map((h) => h.label),
          breakTitle: 'In Seller Info Needed now, by stage', bunit: '', breakdown: PD.sin.map((s) => [s.name, s.open || 0]), how: 'Pipedrive: open deals per stage (deal summary); waiting = days since stage change, followed deals', ticket },
      });
    }
    const K = PD.km1;
    if (K && K.avg != null && K.weeks >= 3 && K.avg - K.rate >= 1) {
      out.push({
        fingerprint: '4|km1|drop', branch: '4', km: ['KM1'], category: ['Conversion'], priority: 'High', confidence: 'Medium', impact: (K.avg - K.rate) * 30, value: K.avg - K.rate,
        title: `Key Metric 1 fell to ${pct(K.rate)}`,
        details: `${pct(K.rate)} of valuations in the week of ${K.week} were sold within 14 days, against ${pct(K.avg)} for the weeks before.`,
        evidence: 'Weekly Key Metric 1: ' + PD.weeks.filter((w) => w.km1 != null).map((w) => `${w.label} ${w.km1}%`).join(', ') + '.',
        recommendation: 'Look at the To the sale tab for the stage where that week lost most, then at the M2 and SIN numbers for the same week.',
        payload: { big: pct(K.rate), bigCap: `Key Metric 1, week of ${K.week}`, change: `▼ ${r1(K.avg - K.rate)} pts vs earlier weeks`, bad: true,
          trendTitle: 'Key Metric 1, by valuation week', unit: '%', trend: PD.weeks.filter((w) => w.km1 != null).map((w) => w.km1), trendLabels: PD.weeks.filter((w) => w.km1 != null).map((w) => w.label),
          breakTitle: '', breakdown: [], how: 'PostHog valuation time + Pipedrive won_time, joined daily by Listing ID', ticket: null },
      });
    }
  }
  return out.sort((a, b) => b.impact - a.impact);
}

// Priority suggestions: a ticket tied to a strong insight but ranked low in Notion. Never written without the PM's OK.
export function suggestPriorities(candidates, tickets) {
  if (!tickets) return [];
  const rankOf = (p) => ({ P0: 0, P1: 1, P2: 2, P3: 3 }[(p || 'P9').slice(0, 2)] ?? 9);
  const out = [], done = new Set();
  for (const c of candidates) {
    const tk = c.payload && c.payload.ticket;
    if (!tk || done.has(tk.id)) continue;
    const t = tickets.find((x) => x.id === tk.id);
    if (!t) continue;
    const want = c.priority === 'High' ? 1 : c.priority === 'Medium' ? 2 : null;
    const have = rankOf(t.priority);
    if (want == null || have <= want) continue;
    done.add(t.id);
    out.push({
      id: t.id, type: t.type === 'Incident' ? 'Incident' : 'Feature request', title: t.title, status: t.status || 'No status', r: t.r, i: t.i, c: t.c, e: t.e, url: t.url,
      from: have === 9 ? 'P9' : 'P' + have, to: 'P' + want, dir: 1, fingerprint: c.fingerprint,
      reason: c.title, why: `${c.details} The ticket targets this, but sits at ${t.priority || 'no priority'} in Notion.`,
      tiles: [[c.payload.big, c.payload.bigCap], [c.payload.change || '–', 'context'], [c.priority, 'insight priority']],
    });
    if (out.length >= 3) break;
  }
  return out;
}

// ---------- Notion ----------
async function notion(path, method, body) {
  if (process.env.NOTION_FIXTURES_FILE) return fakeNotion(path, method, body);
  const res = await fetch(`https://api.notion.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Notion ${method} ${path.split('?')[0]} failed: ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return res.json();
}
const DS = () => process.env.NOTION_INSIGHTS_DATA_SOURCE_ID || 'c812ca02-35b4-47e0-b87f-b258ac5708f7';

async function queryAll(filter) {
  const out = [];
  let cursor;
  for (let i = 0; i < 5; i++) {
    const json = await notion(`/data_sources/${DS()}/query`, 'POST', { filter, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    out.push(...json.results);
    if (!json.has_more) break;
    cursor = json.next_cursor;
  }
  return out;
}

const rt = (s) => ({ rich_text: [{ type: 'text', text: { content: String(s || '').slice(0, 1990) } }] });
const plain = (p) => (p && (p.title || p.rich_text) ? (p.title || p.rich_text).map((t) => t.plain_text).join('') : '');
function readRow(page) {
  const p = page.properties || {};
  return {
    pageId: page.id, url: page.url,
    title: plain(p.Insight), details: plain(p.Details), recommendation: plain(p.Recommendation), evidence: plain(p.Evidence),
    status: p.Status && p.Status.select ? p.Status.select.name : null,
    branch: p.Branch && p.Branch.select ? p.Branch.select.name : null,
    km: p['Key Metric'] && p['Key Metric'].multi_select ? p['Key Metric'].multi_select.map((x) => x.name) : [],
    priority: p.Priority && p.Priority.select ? p.Priority.select.name : null,
    generatedBy: p['Generated By'] && p['Generated By'].select ? p['Generated By'].select.name : null,
    fingerprint: plain(p.Fingerprint),
    lastSeen: p['Last Seen'] && p['Last Seen'].date ? p['Last Seen'].date.start : null,
    timesSeen: p['Times Seen'] ? p['Times Seen'].number || 0 : 0,
    edited: page.last_edited_time,
  };
}

function contentProps(c, today) {
  return {
    Insight: { title: [{ type: 'text', text: { content: c.title.slice(0, 200) } }] },
    Details: rt(c.details),
    Evidence: rt(c.evidence),
    Recommendation: rt(c.recommendation),
    'Detected On': { date: { start: today } },
    'Last Seen': { date: { start: today } },
  };
}

// Writes today's candidates into the Insights Repository and refreshes the Home snapshot (insights.json).
export async function logInsights(candidates, tickets, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const state = (await readState('insights-state.json')) || { dismissed: {} };
  const rows = (await queryAll({ property: 'Generated By', select: { equals: 'Seller OS' } })).map(readRow);
  const byFp = {};
  rows.forEach((r) => { if (r.fingerprint && (!byFp[r.fingerprint] || r.status !== 'Dismissed')) byFp[r.fingerprint] = r; });
  const result = { created: 0, updated: 0, reopened: 0, staleNoted: 0, skippedCap: 0 };
  const seen = new Set();
  const held = new Set(); // open insights seen on an earlier run too: only these may drive a priority suggestion

  for (const c of candidates) {
    seen.add(c.fingerprint);
    const row = byFp[c.fingerprint];
    if (!row) {
      if (result.created >= MAX_NEW_PER_DAY) { result.skippedCap += 1; continue; }
      await notion('/pages', 'POST', {
        parent: { type: 'data_source_id', data_source_id: DS() },
        properties: {
          ...contentProps(c, today),
          Status: { select: { name: 'New' } },
          'Generated By': { select: { name: 'Seller OS' } },
          'Source System': { select: { name: 'PostHog' } },
          Fingerprint: rt(c.fingerprint),
          Branch: { select: { name: c.branch } },
          'Key Metric': { multi_select: c.km.map((name) => ({ name })) },
          Category: { multi_select: c.category.map((name) => ({ name })) },
          Priority: { select: { name: c.priority } },
          Confidence: { select: { name: c.confidence } },
          'Times Seen': { number: 1 },
        },
      });
      result.created += 1;
    } else if (row.status === 'Dismissed') {
      const base = state.dismissed[c.fingerprint];
      if (base == null) { state.dismissed[c.fingerprint] = c.value; continue; }
      if (c.value >= base * REOPEN_FACTOR && c.value > base) {
        await notion(`/pages/${row.pageId}`, 'PATCH', { properties: {
          ...contentProps(c, today),
          Details: rt(`${c.details}\n\nReopened by Seller OS on ${today}: clearly worse since it was dismissed (${r1(base)} → ${r1(c.value)}).`),
          Status: { select: { name: 'New' } },
          'Times Seen': { number: row.timesSeen + 1 },
        } });
        delete state.dismissed[c.fingerprint];
        result.reopened += 1;
      }
    } else {
      // Open (New, Acting, Watching): refresh content and counters; Status and PM Notes are never touched.
      await notion(`/pages/${row.pageId}`, 'PATCH', { properties: { ...contentProps(c, today), 'Times Seen': { number: row.timesSeen + 1 } } });
      if (row.lastSeen && row.lastSeen < today) held.add(c.fingerprint);
      result.updated += 1;
    }
  }
  // No longer detected: a note after 14 days, once; the status stays.
  for (const r of rows) {
    if (seen.has(r.fingerprint) || r.status === 'Dismissed' || !r.lastSeen) continue;
    if (now - new Date(r.lastSeen) < STALE_DAYS * DAY || r.details.includes('No longer detected since')) continue;
    await notion(`/pages/${r.pageId}`, 'PATCH', { properties: { Details: rt(`${r.details}\n\nNo longer detected since ${r.lastSeen}.`) } });
    result.staleNoted += 1;
  }
  // Forget dismissal baselines for rows that were reopened by hand.
  Object.keys(state.dismissed).forEach((fp) => { if (!byFp[fp] || byFp[fp].status !== 'Dismissed') delete state.dismissed[fp]; });
  await writeState('insights-state.json', state);

  // Home shows New and Watching insights from every generator, Seller OS's with today's chart data.
  const shown = (await queryAll({ or: [{ property: 'Status', select: { equals: 'New' } }, { property: 'Status', select: { equals: 'Watching' } }] })).map(readRow);
  const payloads = Object.fromEntries(candidates.map((c) => [c.fingerprint, c.payload]));
  const rank = { High: 0, Medium: 1, Low: 2 };
  shown.sort((a, b) => (a.generatedBy === 'Seller OS' ? 0 : 1) - (b.generatedBy === 'Seller OS' ? 0 : 1) || (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3) || (a.edited < b.edited ? 1 : -1));
  const items = shown.map((r) => ({ ...r, pageId: undefined, payload: payloads[r.fingerprint] || null, live: seen.has(r.fingerprint) }));
  const suggestions = suggestPriorities(candidates.filter((c) => held.has(c.fingerprint)), tickets);
  await writeState('insights.json', { generatedAt: now.toISOString(), items, suggestions });
  return { ...result, candidates: candidates.length, shownOnHome: items.length, suggestions: suggestions.length };
}
