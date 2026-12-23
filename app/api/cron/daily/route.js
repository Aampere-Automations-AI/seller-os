// Daily job, called by Vercel Cron (see vercel.json) with "Authorization: Bearer <CRON_SECRET>".
// Order: Pipedrive join, Notion Work Items, then insight logging on the fresh snapshot. Each step runs even if one before it failed.
// Every step logs to Vercel's runtime logs (search "seller-os"), and the whole run is kept as last-run.json, shown at /api/status.
import { syncNotion, syncPipedrive } from '../../../../lib/sync';
import { pipedriveConfigured } from '../../../../lib/pipedrive';
import { notionConfigured } from '../../../../lib/notion';
import { posthogConfigured } from '../../../../lib/posthog';
import { buildSnapshot } from '../../../../lib/snapshot';
import { detectInsights, logInsights } from '../../../../lib/insights';
import { readState, writeState } from '../../../../lib/store';
import { envCheck, errText, log } from '../../../../lib/log';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function step(name, fn) {
  const t = Date.now();
  try {
    const out = await fn();
    log(`cron.${name}.done`, { ms: Date.now() - t, result: out });
    return { ...out, ms: Date.now() - t };
  } catch (e) {
    log(`cron.${name}.failed`, { ms: Date.now() - t, error: errText(e) }, 'error');
    return { error: errText(e), ...(e.stats ? { stats: e.stats } : {}), ms: Date.now() - t };
  }
}

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    log('cron.unauthorized', { cronSecretSet: Boolean(secret), authHeader: Boolean(request.headers.get('authorization')) }, 'warn');
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const startedAt = new Date().toISOString();
  const env = envCheck();
  log('cron.start', { env });
  const result = {};
  if (pipedriveConfigured() && posthogConfigured()) result.pipedrive = await step('pipedrive', syncPipedrive);
  else result.pipedrive = { skipped: 'PIPEDRIVE_API_TOKEN, PIPEDRIVE_COMPANY_DOMAIN or POSTHOG_PERSONAL_API_KEY missing' };
  if (notionConfigured()) result.notion = await step('notion', syncNotion);
  else result.notion = { skipped: 'NOTION_TOKEN missing' };
  if (notionConfigured() && posthogConfigured()) {
    result.insights = await step('insights', async () => {
      const snap = await buildSnapshot();
      const nt = await readState('notion.json');
      return logInsights(detectInsights(snap, nt ? nt.items : null), nt ? nt.items : null);
    });
  } else result.insights = { skipped: 'NOTION_TOKEN or POSTHOG_PERSONAL_API_KEY missing' };
  for (const [k, v] of Object.entries(result)) if (v.skipped) log(`cron.${k}.skipped`, { reason: v.skipped }, 'warn');
  const failed = Object.values(result).some((r) => r.error);
  const report = { startedAt, finishedAt: new Date().toISOString(), ok: !failed, env, result };
  try { await writeState('last-run.json', report); } catch (e) { report.reportNotSaved = errText(e); }
  log('cron.finished', { ok: !failed, ms: Date.parse(report.finishedAt) - Date.parse(startedAt) }, failed ? 'error' : 'info');
  return Response.json(report, { status: failed ? 500 : 200 });
}
