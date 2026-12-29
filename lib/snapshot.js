// Builds the data snapshot both screens read. Pure numbers and labels, no personal data.
// Metric definitions follow docs/METRICS.md; queries live in posthog/*.sql.
import { ENDPOINTS, posthogConfigured, runEndpoint } from './posthog';
import { readState, storeConfigured } from './store';
import { log } from './log';

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
const r1 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 10) / 10);
const sum = (arr, f) => arr.reduce((s, x) => s + (f ? f(x) : x), 0);
const avg = (arr) => (arr.length ? sum(arr) / arr.length : null);
const d = (s) => new Date(String(s).slice(0, 10) + 'T00:00:00Z');
const dayLabel = (s) => { const x = d(s); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };
const monthLabel = (s, withYear) => { const x = d(s); return MONTHS[x.getUTCMonth()] + (withYear ? ` ${x.getUTCFullYear()}` : ''); };

// Share of the current Monday-to-Sunday week (Europe/Berlin) that has passed.
function weekProgress(now) {
  const berlin = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
  const dow = (berlin.getDay() + 6) % 7;
  return Math.min(1, Math.max(0.05, (dow * 24 + berlin.getHours() + berlin.getMinutes() / 60) / 168));
}

// Step order as sellers actually move through the forms (median time after the first step, checked 17 Dec 2026).
const M1_STEPS = [
  ['Country', 'country_view'], ['Registration date', 'registration_date_view'], ['VIN', 'vin_view'], ['Confirm vehicle', 'vehicle_confirmed_view'],
  ['Mileage', 'mileage_view'], ['Seller type', 'seller_type_view'], ['Contact details', 'contact_information_view'], ['Valuation shown', 'valuation_shown'],
];
const M2_STEPS = [
  ['Car ownership', 'car_ownership_view'], ['Documents', 'car_documents_view'], ['Equipment', 'equipments_view'], ['Photo instructions', 'photo_upload_instructions_view'],
  ['Exterior photos', 'exterior_photos_view'], ['Interior photos', 'interior_photos_view'], ['Registration document photos', 'registration_document_photos_view'],
  ['Vehicle defects', 'vehicle_defects_view'], ['Confirmation', 'confirmation_view'], ['M2 completed', 'full_conversion'],
];
const SEG_ORDER = {
  device: ['Mobile', 'Desktop', 'Tablet'],
  browser: ['Chrome', 'Safari', 'Samsung Internet', 'Other'],
  channel: ['Paid search', 'SEO', 'Meta', 'Other'],
};

function segmentsFor(steps, dim, events) {
  if (SEG_ORDER[dim]) return SEG_ORDER[dim];
  const totals = {};
  steps.filter((s) => s.dim === dim && events.includes(s.event)).forEach((s) => { const k = s.segment === 'Other campaigns' ? 'Other' : s.segment; totals[k] = (totals[k] || 0) + s.persons; });
  if (totals.Other) { const o = totals.Other; delete totals.Other; const top = Object.keys(totals).sort((a, b) => totals[b] - totals[a]).slice(0, 3); return Object.keys(totals).length > 3 || o ? top.concat('Other') : top; }
  const top = Object.keys(totals).sort((a, b) => totals[b] - totals[a]).slice(0, 3);
  return Object.keys(totals).length > 3 ? top.concat('Other') : top;
}

function stepTable(steps, defs) {
  const events = defs.map((x) => x[1]);
  const dims = ['device', 'browser', 'campaign'];
  const segs = Object.fromEntries(dims.map((dm) => [dm, segmentsFor(steps, dm, events)]));
  const rows = defs.map(([label, event]) => {
    const all = steps.find((s) => s.event === event && s.dim === 'all');
    const bySeg = {};
    dims.forEach((dm) => {
      const named = segs[dm];
      const out = Object.fromEntries(named.map((n) => [n, 0]));
      steps.filter((s) => s.event === event && s.dim === dm).forEach((s) => {
        const key = named.includes(s.segment) ? s.segment : named.includes('Other') ? 'Other' : null;
        if (key) out[key] += s.persons;
      });
      bySeg[dm] = named.map((n) => out[n]);
    });
    return { label, event, n: all ? all.persons : 0, seg: bySeg };
  });
  const window = Math.max(0, defs.findIndex((x) => x[1] === 'registration_date_view'));
  return { segs, rows, window: defs[0][1] === 'country_view' ? window : 0 };
}

function laneShares(steps, path) {
  const out = {};
  ['device', 'browser', 'channel'].forEach((dm) => {
    out[dm] = SEG_ORDER[dm].map((name) => {
      const hits = steps.filter((s) => s.event === 'country_view' && s.dim === `${dm}@${path}`);
      if (name === 'Other' && dm === 'browser') return sum(hits.filter((s) => !['Chrome', 'Safari', 'Samsung Internet'].includes(s.segment)), (s) => s.persons);
      if (name === 'Tablet' && dm === 'device') return sum(hits.filter((s) => !['Mobile', 'Desktop'].includes(s.segment)), (s) => s.persons);
      return sum(hits.filter((s) => s.segment === name), (s) => s.persons);
    });
  });
  return out;
}

export function shapePosthog({ weekly, steps, cohorts, sifDates }, now = new Date()) {
  const prog = weekProgress(now);
  const W = weekly.slice(-9);
  const cur = W[W.length - 1];
  const prev = W.slice(0, -1);
  const series = (f) => W.map(f);
  const paced = (arr) => arr.map((v, i) => (i === arr.length - 1 ? v / prog : v));

  const lpRate = series((w) => pct(w.lp_to_sf, w.lp_visits));
  const m1Rate = series((w) => pct(w.m1_converted, w.m1_starters));
  const m2Rate = series((w) => pct(w.m2_converted, w.m2_starters));
  const sfLp = series((w) => w.sf_visits - w.sf_whatsapp - w.sf_direct);

  // Tracking check: valuation_shown share of M1 starters far below its 8-week norm.
  const alerts = [];
  const m1Avg = avg(prev.map((w) => pct(w.m1_converted, w.m1_starters)).filter((x) => x != null));
  if (m1Avg && m1Rate[m1Rate.length - 1] != null && m1Rate[m1Rate.length - 1] < m1Avg * 0.6) {
    alerts.push({ id: 'valuation_shown_tracking', text: `valuation_shown is firing far less than usual this week (M1 CR ${r1(m1Rate[m1Rate.length - 1])}% vs ${r1(m1Avg)}% on average), while sellers still finish the contact step. Likely a tracking break: M1 CR, Key Metric 1 and the retention pool read low until it is fixed.` });
  }

  // Overview river: the latest weekly valuation cohort that has had its full 7 days (+ the week itself).
  const C = cohorts.map((c) => ({ ...c, start: d(c.cohort_week) }));
  const riverCohort = [...C].reverse().find((c) => c.start.getTime() + 14 * DAY <= now.getTime()) || C[C.length - 1];
  const rw = W.find((w) => String(w.week).slice(0, 10) === String(riverCohort.cohort_week).slice(0, 10)) || prev[prev.length - 1];
  const rEnd = new Date(riverCohort.start.getTime() + 6 * DAY);

  // Retention (Key Metric 2 and its early signals): only cohorts fully past each window.
  const rate = (back, due) => { const b = sum(C, (c) => (c[due] === c.pool7 && c.pool7 > 0 ? c[back] : 0)); const t = sum(C, (c) => (c[due] === c.pool7 && c.pool7 > 0 ? c[due] : 0)); return { rate: r1(pct(b, t)), base: t }; };
  const back30 = rate('back30', 'due30'), back90 = rate('back90', 'due90'), back180 = rate('back180', 'due180'), back365 = rate('back365', 'due365');
  const sifBack = { rate: r1(pct(sum(C, (c) => c.sif_back), sum(C, (c) => c.sif_due))), base: sum(C, (c) => c.sif_due) };

  // Mosaic: cohorts grouped by month; a cell shows only once every cohort in the month is past the window.
  const byMonth = {};
  C.forEach((c) => { const k = String(c.cohort_week).slice(0, 7); (byMonth[k] = byMonth[k] || []).push(c); });
  const mosaic = Object.keys(byMonth).sort().slice(-12).map((k) => {
    const g = byMonth[k];
    const cell = (back, due) => (g.every((c) => c[due] === c.pool7) && sum(g, (c) => c.pool7) > 0 ? r1(pct(sum(g, (c) => c[back]), sum(g, (c) => c.pool7))) : null);
    return { label: monthLabel(k + '-01', true), cells: [cell('back30', 'due30'), cell('back90', 'due90'), cell('back180', 'due180'), cell('back365', 'due365')] };
  });

  return {
    asOf: now.toISOString(),
    prog: r1(prog),
    alerts,
    weeks: series((w) => dayLabel(w.week)),
    weekly: {
      lp: series((w) => w.lp_visits), sf: series((w) => w.sf_visits), sfLp, sfWa: series((w) => w.sf_whatsapp), sfDr: series((w) => w.sf_direct),
      lpRate: lpRate.map(r1), m1Rate: m1Rate.map(r1), m2Rate: m2Rate.map(r1),
      m2Completed: series((w) => w.m2_completed), remindLater: series((w) => w.remind_later),
      refSignups: series((w) => w.referral_signups), refSales: series((w) => w.referral_sales),
      sfPaced: paced(series((w) => w.sf_visits)).map(Math.round),
    },
    thisWeek: {
      lpVisits: cur.lp_visits, sf: cur.sf_visits, sfLp: sfLp[sfLp.length - 1], sfWa: cur.sf_whatsapp, sfDr: cur.sf_direct,
      lpRate: r1(lpRate[lpRate.length - 1]), lpRateAvg: r1(avg(lpRate.slice(0, -1).filter((x) => x != null))),
      m1Rate: r1(m1Rate[m1Rate.length - 1]), m1RateAvg: r1(m1Avg),
      m2Rate: r1(m2Rate[m2Rate.length - 1]), m2RateAvg: r1(avg(m2Rate.slice(0, -1).filter((x) => x != null))),
      sfDrPace: r1(pct(cur.sf_direct / prog, avg(prev.map((w) => w.sf_direct))) - 100),
      remindLater: cur.remind_later, refSignups: cur.referral_signups, refSales: cur.referral_sales,
    },
    river: {
      label: `${dayLabel(riverCohort.cohort_week)} – ${dayLabel(rEnd.toISOString())}`, week: String(riverCohort.cohort_week).slice(0, 10),
      lp: rw ? rw.lp_visits : 0, sf: rw ? rw.sf_visits : 0,
      rin: { lp: rw ? rw.sf_visits - rw.sf_whatsapp - rw.sf_direct : 0, dr: rw ? rw.sf_direct : 0, wa: rw ? rw.sf_whatsapp : 0 },
      valued: riverCohort.valued, m2: riverCohort.m2_7d, m2_24h: riverCohort.m2_24h, sif: riverCohort.sif, pool7: riverCohort.pool7,
      pool24: riverCohort.valued - riverCohort.m2_24h,
      poolSinceStart: sum(C, (c) => c.pool7), firstCohort: monthLabel(C[0].cohort_week, true),
    },
    retention: { back30, back90, back180, back365, sifBack, km2Available: back365.base > 0, firstFullYear: monthLabel(new Date(C[0].start.getTime() + 365 * DAY).toISOString(), true) },
    m1: stepTable(steps, M1_STEPS),
    m2: stepTable(steps, M2_STEPS),
    lanes: { lp: laneShares(steps, 'lp'), wa: laneShares(steps, 'wa'), dr: laneShares(steps, 'dr') },
    mosaic,
    sifDates: sifDates.map((x) => [monthLabel(x.planned_month), x.sif_sellers]),
  };
}

// Key Metric 1 and the after-the-forms stages, from the daily Pipedrive join (lib/sync.js) and PostHog's weekly valuations.
// A week counts for Key Metric 1 once 14 days have passed for its last valuation and at least 95% of its listings were matched.
export function shapePipedrive(pd, weekly, now = new Date()) {
  const vals = Object.fromEntries((weekly || []).map((w) => [String(w.week).slice(0, 10), Number(w.valuation_shown) || 0]));
  const weeks = pd.weeks.map((w) => {
    const valuations = vals[w.week] ?? null;
    const ready = w.complete14 && w.inWindow && w.m2 > 0 && w.coverage >= 0.95 && valuations > 0;
    return Object.assign({}, w, { label: dayLabel(w.week), valuations, km1: ready ? r1(pct(w.won14, valuations)) : null });
  });
  const done = weeks.filter((w) => w.km1 != null);
  const last = done[done.length - 1] || null;
  const prev = done.slice(0, -1);
  // Pipeline order when the job saved it; a snapshot from before 23 Dec 2026 lacks the new carvertical stage until the next run.
  const sinIds = (pd.stageOrder || Object.keys(pd.stageNames || {})).map(String);
  return {
    asOf: pd.generatedAt,
    km1: last ? { rate: last.km1, week: last.label, avg: r1(avg(prev.map((w) => w.km1))), weeks: done.length } : null,
    weeks,
    sin: sinIds.map((id) => ({ id: Number(id), name: pd.stageNames[id], open: pd.stageCounts[id] ?? null, ...pd.sinWait[id] })),
    sinTotal: sum(sinIds, (id) => pd.stageCounts[id] || 0),
    sinHistory: (pd.stageHistory || []).slice(-9).map((h) => ({ label: dayLabel(h.date), n: sum(sinIds, (id) => h.counts[id] || 0) })),
    bidsNow: pd.stageCounts[199] ?? null,
    sifNow: pd.stageCounts[221] ?? null,
    coverage: pd.coverage,
    budget: pd.budget,
  };
}

function shapeNotion(nt) {
  return { asOf: nt.generatedAt, items: nt.items };
}

// "Worth a look" flags per dashboard view, shared by the wall tabs and the app nav (thresholds in docs/METRICS.md).
function worstLoss(def) {
  if (!def || !def.rows) return 0;
  let worst = 0;
  for (let i = Math.max(0, def.window || 0); i < def.rows.length - 1; i++) {
    const a = def.rows[i].n, b = def.rows[i + 1].n;
    if (a >= 30) worst = Math.max(worst, 1 - b / a);
  }
  return worst;
}
export function flagsFor(snap) {
  const P = snap.posthog, PD = snap.pipedrive, f = { overview: false, arrival: false, m1: false, m2: false, back: false, sale: false };
  if (P) {
    const T = P.thisWeek || {};
    f.arrival = T.lpRate != null && T.lpRateAvg != null && T.lpRateAvg - T.lpRate >= 2;
    f.m1 = !!(P.alerts && P.alerts.length) || worstLoss(P.m1) >= 0.3;
    f.m2 = worstLoss(P.m2) >= 0.3 || (T.m2Rate != null && T.m2RateAvg != null && T.m2RateAvg - T.m2Rate >= 3);
  }
  if (PD && PD.sin) f.sale = PD.sin.some((r) => (r.over7 || 0) >= 5);
  f.overview = f.arrival || f.m1 || f.m2 || f.back || f.sale;
  return f;
}

export async function buildSnapshot() {
  const snapshot = { generatedAt: new Date().toISOString(), sources: { posthog: 'sample', pipedrive: 'sample', notion: 'sample', insights: 'sample' }, errors: [], posthog: null, pipedrive: null, notion: null, insights: null };
  let weekly = null;
  if (posthogConfigured()) {
    try {
      const [w, steps, cohorts, sifDates] = await Promise.all([
        runEndpoint(ENDPOINTS.weekly), runEndpoint(ENDPOINTS.steps), runEndpoint(ENDPOINTS.cohorts), runEndpoint(ENDPOINTS.sifDates),
      ]);
      weekly = w;
      snapshot.posthog = shapePosthog({ weekly, steps, cohorts, sifDates });
      snapshot.sources.posthog = 'live';
    } catch (err) {
      snapshot.sources.posthog = 'error';
      snapshot.errors.push(String(err.message || err).slice(0, 300));
    }
  }
  if (storeConfigured()) {
    try {
      const pd = await readState('pipedrive.json');
      if (pd) { snapshot.pipedrive = shapePipedrive(pd, weekly); snapshot.sources.pipedrive = 'live'; }
    } catch (err) {
      snapshot.sources.pipedrive = 'error';
      snapshot.errors.push('Pipedrive snapshot: ' + String(err.message || err).slice(0, 300));
    }
    try {
      const ins = await readState('insights.json');
      if (ins) { snapshot.insights = { asOf: ins.generatedAt, items: ins.items, suggestions: ins.suggestions || [] }; snapshot.sources.insights = 'live'; }
    } catch (err) {
      snapshot.sources.insights = 'error';
      snapshot.errors.push('Insights snapshot: ' + String(err.message || err).slice(0, 300));
    }
    try {
      const nt = await readState('notion.json');
      if (nt) { snapshot.notion = shapeNotion(nt); snapshot.sources.notion = 'live'; }
    } catch (err) {
      snapshot.sources.notion = 'error';
      snapshot.errors.push('Notion snapshot: ' + String(err.message || err).slice(0, 300));
    }
  }
  snapshot.flags = snapshot.posthog || snapshot.pipedrive ? flagsFor(snapshot) : null;
  // Why a source is not live yet, in plain words (also on /api/status).
  const noStore = 'no Blob store connected to this deployment (neither BLOB_STORE_ID nor BLOB_READ_WRITE_TOKEN is set)';
  const noFile = (f) => `the daily job has not saved ${f} yet: see /api/status for the last run`;
  snapshot.sourceNotes = {
    posthog: snapshot.sources.posthog === 'live' ? null : posthogConfigured() ? 'PostHog call failed: see errors' : 'POSTHOG_PERSONAL_API_KEY not set',
    pipedrive: snapshot.sources.pipedrive === 'live' ? null : snapshot.sources.pipedrive === 'error' ? 'reading the snapshot failed: see errors' : !storeConfigured() ? noStore : noFile('pipedrive.json'),
    notion: snapshot.sources.notion === 'live' ? null : snapshot.sources.notion === 'error' ? 'reading the snapshot failed: see errors' : !storeConfigured() ? noStore : noFile('notion.json'),
    insights: snapshot.sources.insights === 'live' ? null : snapshot.sources.insights === 'error' ? 'reading the snapshot failed: see errors' : !storeConfigured() ? noStore : noFile('insights.json'),
  };
  const notLive = Object.entries(snapshot.sourceNotes).filter(([, v]) => v);
  if (notLive.length) log('snapshot.not_live', Object.fromEntries(notLive), snapshot.errors.length ? 'warn' : 'info');
  if (snapshot.errors.length) log('snapshot.errors', { errors: snapshot.errors }, 'error');
  return snapshot;
}
