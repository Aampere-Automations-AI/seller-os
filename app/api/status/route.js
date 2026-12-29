// Plain status of the data plumbing, for checking the setup without digging through Vercel logs (which Vercel keeps
// only for a short time). Booleans, counts and timestamps only: no tokens, no listing or deal IDs, no personal data.
import { envCheck, errText } from '@/lib/log';
import { probeStore, readState, storeConfigured } from '@/lib/store';

export const dynamic = 'force-dynamic';

async function safeRead(name) {
  try { return { ok: true, data: await readState(name) }; } catch (e) { return { ok: false, error: errText(e) }; }
}

export async function GET(request) {
  const env = envCheck();
  const out = { checkedAt: new Date().toISOString(), env, store: { configured: storeConfigured() }, files: {}, lastRun: null, problems: [] };
  if (!env.CRON_SECRET) out.problems.push('CRON_SECRET is not set, so Vercel Cron gets 401 and the daily job never runs.');
  if (!out.store.configured) out.problems.push('No Blob store is connected to this deployment: the daily job cannot save anything, so Pipedrive, Notion and insights stay on sample data. Connect a private Blob store to the project (Storage tab) for Production, then redeploy.');
  if (env.PIPEDRIVE_COMPANY_DOMAIN && env.PIPEDRIVE_COMPANY_DOMAIN !== env.pipedriveDomainUsed.replace(/\.pipedrive\.com$/, '')) out.problems.push(`PIPEDRIVE_COMPANY_DOMAIN is "${env.PIPEDRIVE_COMPANY_DOMAIN}"; the app now uses "${env.pipedriveDomainUsed}". Setting it to just the subdomain is cleaner.`);
  if (out.store.configured) {
    for (const f of ['pipedrive.json', 'notion.json', 'insights.json']) {
      const r = await safeRead(f);
      out.files[f] = r.ok ? (r.data ? { saved: r.data.generatedAt || true } : { saved: false }) : { error: r.error };
      if (!r.ok) out.problems.push(`Reading ${f} failed: ${r.error}`);
    }
    // Only when a read fails: Vercel's own reason.
    if (Object.values(out.files).some((f) => f.error)) out.store.probe = await probeStore(request.headers.get('x-vercel-oidc-token'));
    const st = await safeRead('pipedrive-state.json');
    if (st.ok && st.data) {
      const t = Object.values(st.data.tracked || {});
      out.files['pipedrive-state.json'] = { lastRun: st.data.lastRun, listings: t.length, matched: t.filter((e) => e.deal).length, read: t.filter((e) => e.checked).length, noDealAfterRetries: t.filter((e) => !e.deal && e.tries >= 2).length, waiting: t.filter((e) => !e.deal && e.tries < 2).length };
    } else out.files['pipedrive-state.json'] = st.ok ? { saved: false } : { error: st.error };
    const lr = await safeRead('last-run.json');
    if (lr.ok && lr.data) {
      out.lastRun = lr.data;
      for (const [k, v] of Object.entries(lr.data.result || {})) if (v.error) out.problems.push(`Last run, ${k}: ${v.error}`);
    } else if (lr.ok) out.problems.push('No run report yet: the daily job has not finished a run since logging was added (next run 04:30 UTC, or press Run on the cron job in Vercel).');
  }
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
}
