// Server-side Pipedrive access for the daily sync. Read-only.
// Aampere's Pipedrive API quota is limited: every call here counts the records it reads against a daily budget
// (default 900, always below the 1,000-record rule in CLAUDE.md). Stage counts use the summary endpoint, which reads no records.
import { readFile } from 'node:fs/promises';
import { errText, log, pipedriveHost } from './log';

export const LISTING_ID_FIELD = 'a0da0d7e07b8d466c2c98bb1e108ab3364ba194f';

// Stages Seller OS follows (Seller Info Needed confirmed by Alex 23 Dec 2026; the rest proposed, see docs/METRICS.md).
// Seller Info Needed = 5 stages of the Preparation pipeline (22), labelled with their Pipedrive names, in pipeline order.
export const SIN_ORDER = [358, 380, 355, 378, 379];
export const STAGES = {
  sin: { 358: 'Reg doc missing', 380: 'Individual contacted', 355: 'Carvertical entry > 2500€', 378: 'Serviceheft missing', 379: 'Photos missing' },
  bids: 199, // Closing (18) "Auction finished - bids"
  sif: 221, // Verkäufer (5) "Sell in Future"
};
// Closing-pipeline stages that come after bids arrived (198 bids while running, 199, offer sent, agreement, contract).
export const AFTER_BIDS = [198, 199, 312, 357, 248, 291, 292];
// Verbal agreement or contract being drawn up = the seller accepted the offer.
export const OFFER_ACCEPTED = [248, 291, 292];
export const PREP_PIPELINE = 22;

export function pipedriveConfigured() {
  return Boolean((process.env.PIPEDRIVE_API_TOKEN && process.env.PIPEDRIVE_COMPANY_DOMAIN) || process.env.PIPEDRIVE_FIXTURES_FILE);
}

export class RecordBudget {
  constructor(limit) {
    this.limit = limit;
    this.used = 0;
    this.requests = 0;
  }
  left() { return this.limit - this.used; }
  spend(n) { this.used += n; this.requests += 1; }
}

let fixtureDeals = null;
async function fixtures() {
  if (!fixtureDeals) fixtureDeals = JSON.parse(await readFile(process.env.PIPEDRIVE_FIXTURES_FILE, 'utf8')).data;
  return fixtureDeals;
}

// Rate-limit headers Pipedrive sends back, for the logs (numbers only).
function limits(res) {
  const out = {};
  res.headers.forEach((v, k) => { if (/^x-(ratelimit|daily)/i.test(k)) out[k] = v; });
  return out;
}

export const apiStats = { calls: 0, retries: 0, failures: 0, lastLimits: null };

// One Pipedrive call. Retries a rate limit (429) or a server error up to 3 times, waiting as Pipedrive asks.
async function call(pathAndQuery) {
  const route = pathAndQuery.split('?')[0];
  const url = `https://${pipedriveHost(process.env.PIPEDRIVE_COMPANY_DOMAIN)}/api${pathAndQuery}`;
  for (let attempt = 1; ; attempt++) {
    let res;
    apiStats.calls += 1;
    try {
      res = await fetch(url, { headers: { 'x-api-token': process.env.PIPEDRIVE_API_TOKEN, Accept: 'application/json' }, cache: 'no-store' });
    } catch (e) {
      apiStats.failures += 1;
      log('pipedrive.network_error', { route, attempt, error: errText(e), host: pipedriveHost(process.env.PIPEDRIVE_COMPANY_DOMAIN) }, 'error');
      if (attempt >= 3) throw new Error(`Pipedrive ${route}: network error (${errText(e)})`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
      continue;
    }
    apiStats.lastLimits = limits(res);
    if (res.ok) return res.json();
    const text = await res.text().catch(() => '');
    const retryable = res.status === 429 || res.status >= 500;
    log('pipedrive.http_error', { route, status: res.status, attempt, retrying: retryable && attempt < 3, limits: apiStats.lastLimits, body: text.slice(0, 200) }, retryable && attempt < 3 ? 'warn' : 'error');
    if (!retryable || attempt >= 3) {
      apiStats.failures += 1;
      throw new Error(`Pipedrive ${route} failed: ${res.status} ${text.slice(0, 200)}`);
    }
    apiStats.retries += 1;
    const wait = Math.min(30, Number(res.headers.get('retry-after')) || 2 * attempt);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
}

// Open deals in one stage. No records are read: only the count.
export async function stageCount(stageId, budget) {
  budget.spend(0);
  if (process.env.PIPEDRIVE_FIXTURES_FILE) return (await fixtures()).filter((x) => x.stage_id === stageId && x.status === 'open').length;
  const json = await call(`/v1/deals/summary?status=open&stage_id=${stageId}`);
  return (json.data && json.data.total_count) || 0;
}

// The deal for one listing, by the "Listing ID" field. Reads at most 2 records.
export async function dealIdForListing(listingId, budget) {
  if (budget.left() < 2) throw new Error('budget');
  if (process.env.PIPEDRIVE_FIXTURES_FILE) {
    budget.spend(1);
    const hit = (await fixtures()).find((x) => x.custom_fields && x.custom_fields[LISTING_ID_FIELD] === listingId);
    return hit ? hit.id : null;
  }
  const json = await call(`/v2/deals/search?term=${encodeURIComponent(listingId)}&fields=custom_fields&exact_match=true&limit=2`);
  const items = (json.data && json.data.items) || [];
  budget.spend(items.length);
  // Newest deal wins when a listing has more than one (second runs keep the same listing ID).
  const ids = items.map((x) => x.item && x.item.id).filter(Boolean).sort((a, b) => b - a);
  return ids[0] || null;
}

// Up to 100 deals by ID, only those changed since `since` (when given).
export async function dealsByIds(ids, since, budget) {
  if (!ids.length) return [];
  if (budget.left() < ids.length) throw new Error('budget');
  if (process.env.PIPEDRIVE_FIXTURES_FILE) {
    const out = (await fixtures()).filter((x) => ids.includes(x.id) && (!since || x.update_time >= since));
    budget.spend(out.length);
    return out;
  }
  const q = new URLSearchParams({ ids: ids.join(','), limit: '100', custom_fields: LISTING_ID_FIELD });
  if (since) q.set('updated_since', since.replace(/\.\d+Z$/, 'Z'));
  const json = await call(`/v2/deals?${q}`);
  const out = json.data || [];
  budget.spend(out.length);
  return out;
}
