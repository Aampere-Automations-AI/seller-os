// Server-side PostHog access through saved Endpoints (see posthog/*.sql).
// Never import this from client code: it uses the personal API key.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const ENDPOINTS = {
  weekly: 'seller_os_weekly_funnel',
  steps: 'seller_os_form_steps',
  cohorts: 'seller_os_valuation_cohorts',
  sifDates: 'seller_os_sif_planned_dates',
};
// Pinned versions, so a query edit in PostHog can't silently change the dashboard.
const VERSIONS = { seller_os_weekly_funnel: 1, seller_os_form_steps: 1, seller_os_valuation_cohorts: 1, seller_os_sif_planned_dates: 1 };

function toObjects(json) {
  const cols = json.columns || [];
  return (json.results || []).map((row) => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
}

export function posthogConfigured() {
  return Boolean(process.env.POSTHOG_PERSONAL_API_KEY || process.env.SOS_FIXTURES_DIR);
}

export async function runEndpoint(name) {
  // Local development and tests: read saved endpoint results instead of calling PostHog.
  if (process.env.SOS_FIXTURES_DIR) {
    const raw = await readFile(path.join(process.env.SOS_FIXTURES_DIR, `${name}.json`), 'utf8');
    return toObjects(JSON.parse(raw));
  }
  const host = (process.env.POSTHOG_HOST || 'https://eu.posthog.com').replace(/\/$/, '');
  const project = process.env.POSTHOG_PROJECT_ID || '160477';
  const res = await fetch(`${host}/api/projects/${project}/endpoints/${name}/run?version=${VERSIONS[name] || 1}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.POSTHOG_PERSONAL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh: 'cache' }),
    cache: 'no-store',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`PostHog endpoint ${name} failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return toObjects(await res.json());
}
