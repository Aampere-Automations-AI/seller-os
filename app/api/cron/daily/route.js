// Daily job, called by Vercel Cron (see vercel.json) with "Authorization: Bearer <CRON_SECRET>".
// Order: Pipedrive join, Notion Work Items, then insight logging on the fresh snapshot. Each step runs even if one before it failed.
import { syncNotion, syncPipedrive } from '../../../../lib/sync';
import { pipedriveConfigured } from '../../../../lib/pipedrive';
import { notionConfigured } from '../../../../lib/notion';
import { posthogConfigured } from '../../../../lib/posthog';
import { buildSnapshot } from '../../../../lib/snapshot';
import { detectInsights, logInsights } from '../../../../lib/insights';
import { readState } from '../../../../lib/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const result = {};
  if (pipedriveConfigured() && posthogConfigured()) {
    try { result.pipedrive = await syncPipedrive(); } catch (e) { result.pipedrive = { error: e.message }; }
  } else result.pipedrive = { skipped: 'PIPEDRIVE_API_TOKEN, PIPEDRIVE_COMPANY_DOMAIN or POSTHOG_PERSONAL_API_KEY missing' };
  if (notionConfigured()) {
    try { result.notion = await syncNotion(); } catch (e) { result.notion = { error: e.message }; }
  } else result.notion = { skipped: 'NOTION_TOKEN missing' };
  if (notionConfigured() && posthogConfigured()) {
    try {
      const snap = await buildSnapshot();
      const nt = await readState('notion.json');
      result.insights = await logInsights(detectInsights(snap, nt ? nt.items : null), nt ? nt.items : null);
    } catch (e) { result.insights = { error: e.message }; }
  } else result.insights = { skipped: 'NOTION_TOKEN or POSTHOG_PERSONAL_API_KEY missing' };
  const failed = Object.values(result).some((r) => r.error);
  return Response.json(result, { status: failed ? 500 : 200 });
}
