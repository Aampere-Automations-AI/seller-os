// Home search bar: Claude answers a question from the Seller OS snapshot (aggregates only, read-only).
// Guarded by a question length limit, a per-instance rate limit and a daily cap (SOS_ASK_DAILY_LIMIT, default 200).
// Question texts are not stored; only a daily count is kept.
import { buildSnapshot } from '@/lib/snapshot';
import { readState, storeConfigured, writeState } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const VIEWS = ['Overview', '1 · Arrival', '2a · M1', '2b · M2', '3 · Bring back', '4 · To the sale'];
const hits = new Map(); // ip -> timestamps, per server instance

function rateLimited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 8;
}

function losses(def) {
  if (!def) return null;
  return def.rows.map((r, i) => {
    const nx = def.rows[i + 1];
    return { step: r.label, sellers: r.n, lostHerePct: nx && r.n ? Math.round(Math.max(0, 1 - nx.n / r.n) * 1000) / 10 : null,
      byDevice: Object.fromEntries((def.segs.device || []).map((name, j) => [name, r.seg.device ? r.seg.device[j] : null])) };
  });
}

// What Claude sees: the same aggregates the screens show. No personal data is in the snapshot.
function context(snap) {
  const P = snap.posthog, PD = snap.pipedrive;
  return {
    sources: snap.sources,
    posthog: P && {
      asOf: P.asOf, weeks: P.weeks, weekly: P.weekly, thisWeek: P.thisWeek, alerts: P.alerts, river: P.river, retention: P.retention,
      m1Steps_last7days: losses(P.m1), m2Steps_last7days: losses(P.m2), arrivalShares: P.lanes, returnMosaic: P.mosaic, sifPlannedDates: P.sifDates,
    },
    pipedrive: PD && { asOf: PD.asOf, keyMetric1: PD.km1, byValuationWeek: PD.weeks, sellerInfoNeededNow: PD.sin, inSellerInfoNeeded: PD.sinTotal, coverage: PD.coverage },
    notionTickets: snap.notion && snap.notion.items.slice(0, 60).map((t) => ({ id: t.id, title: t.title, type: t.type, status: t.status, priority: t.priority, reach: t.r, impact: t.i, confidence: t.c, effort: t.e })),
    insights: snap.insights && snap.insights.items.slice(0, 20).map((r) => ({ title: r.title, branch: r.branch, status: r.status, details: r.details })),
  };
}

const SYSTEM = `You are Seller OS, Aampere's seller journey dashboard. Aampere is a European C2B marketplace for used electric cars.
Answer the PM's question using ONLY the JSON data you are given (PostHog funnel numbers, the daily Pipedrive join, Notion Work Items, logged insights).
Definitions: M1 = first form (country to valuation shown). M2 = second form (car ownership to full_conversion, "M2 completed").
Key Metric 1 = share of valuations sold (deal won) within 14 days. Key Metric 2 = share of the 7-day pool (valued, no M2, no sell-later within 7 days) back within 12 months; until April 2027 only the 90-day signal exists.
SIF = Sell-In-Future sellers who chose a later sale date. Branches: 1a landing page, 1b advertorial/WhatsApp, 1c direct and referral, 2a M1, 2b M2, 3a SIF, 3b abandoned pool, 4 after the forms to the sale.
Rules: never invent numbers; if the data cannot answer, say so plainly in the lead and say which data would. Mention known caveats (tracking alerts, sample sources, backfill coverage) when they affect the answer.
Be brief and concrete. Use the tool to answer. "view" is the dashboard tab that best shows the answer.`;

const TOOL = {
  name: 'answer',
  description: 'Give the answer shown on the Seller OS Home page.',
  input_schema: {
    type: 'object',
    properties: {
      lead: { type: 'string', description: 'The direct answer, one or two sentences.' },
      figTitle: { type: 'string', description: 'Title of a small bar figure that supports the answer, or empty.' },
      unit: { type: 'string', enum: ['%', ''], description: 'Unit of the figure values.' },
      fig: { type: 'array', maxItems: 5, items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } }, required: ['label', 'value'] } },
      bullets: { type: 'array', maxItems: 4, items: { type: 'string' }, description: 'Two to four short supporting points.' },
      view: { type: 'string', enum: VIEWS },
      sources: { type: 'string', description: 'Which data the answer used, e.g. "PostHog · M2 steps, last 7 days · Notion · AA-304".' },
    },
    required: ['lead', 'fig', 'bullets', 'view', 'sources'],
  },
};

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: 'not_configured' }, { status: 503 });
  let q = '';
  try { q = String((await request.json()).q || '').trim(); } catch { /* empty */ }
  if (!q || q.length > 300) return Response.json({ error: 'bad_question' }, { status: 400 });
  const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  if (rateLimited(ip)) return Response.json({ error: 'rate_limited' }, { status: 429 });

  const limit = Number(process.env.SOS_ASK_DAILY_LIMIT) || 200;
  const today = new Date().toISOString().slice(0, 10);
  let usage = null;
  if (storeConfigured()) {
    usage = (await readState('ask-usage.json').catch(() => null)) || {};
    if (usage.date !== today) usage = { date: today, count: 0 };
    if (usage.count >= limit) return Response.json({ error: 'daily_limit' }, { status: 429 });
  }

  const snap = await buildSnapshot();
  const res = await fetch((process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
      max_tokens: 1200,
      system: SYSTEM,
      tools: [TOOL],
      tool_choice: { type: 'tool', name: 'answer' },
      messages: [{ role: 'user', content: `Data (JSON):\n${JSON.stringify(context(snap))}\n\nQuestion: ${q}` }],
    }),
    cache: 'no-store',
  });
  if (!res.ok) return Response.json({ error: 'claude_failed', status: res.status }, { status: 502 });
  const json = await res.json();
  const use = (json.content || []).find((c) => c.type === 'tool_use');
  if (!use) return Response.json({ error: 'no_answer' }, { status: 502 });
  if (usage) { usage.count += 1; await writeState('ask-usage.json', usage).catch(() => {}); }
  const a = use.input;
  return Response.json({
    lead: a.lead, figTitle: a.figTitle || '', unit: a.unit || '', fig: (a.fig || []).slice(0, 5).map((f) => [String(f.label), Number(f.value) || 0]),
    bullets: (a.bullets || []).slice(0, 4).map(String), view: VIEWS.includes(a.view) ? a.view : 'Overview', sources: a.sources || '',
    live: snap.sources,
  });
}
