import { buildSnapshot } from '@/lib/snapshot';

// Cached on the server for 15 minutes; PostHog's own endpoint cache refreshes hourly.
export const revalidate = 900;

export async function GET() {
  const snapshot = await buildSnapshot();
  return Response.json(snapshot, { headers: { 'Cache-Control': 's-maxage=900, stale-while-revalidate=3600' } });
}
