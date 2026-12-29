// Structured logs for Vercel's runtime logs. One JSON line per event, prefixed with "seller-os", so a search for
// "seller-os" in the Vercel Logs tab finds them. Counts, stage IDs and status codes only: never tokens, names, emails,
// listing IDs or deal IDs.

export function log(event, data = {}, level = 'info') {
  const line = 'seller-os ' + JSON.stringify({ event, ...data });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const errText = (e) => String((e && e.message) || e).slice(0, 300);

// Which settings are present. Booleans only, apart from the Pipedrive company domain (not a secret, and a common
// source of mistakes) and the Vercel environment.
export function envCheck() {
  const has = (k) => Boolean(process.env[k]);
  const domain = process.env.PIPEDRIVE_COMPANY_DOMAIN || null;
  return {
    vercelEnv: process.env.VERCEL_ENV || 'local',
    POSTHOG_PERSONAL_API_KEY: has('POSTHOG_PERSONAL_API_KEY'),
    PIPEDRIVE_API_TOKEN: has('PIPEDRIVE_API_TOKEN'),
    PIPEDRIVE_COMPANY_DOMAIN: domain,
    pipedriveDomainUsed: domain ? pipedriveHost(domain) : null,
    NOTION_TOKEN: has('NOTION_TOKEN'),
    ANTHROPIC_API_KEY: has('ANTHROPIC_API_KEY'),
    CRON_SECRET: has('CRON_SECRET'),
    BLOB_READ_WRITE_TOKEN: has('BLOB_READ_WRITE_TOKEN'),
    BLOB_STORE_ID: has('BLOB_STORE_ID'),
  };
}

// Accepts "aampere", "aampere.pipedrive.com" or "https://aampere.pipedrive.com/" and returns "aampere.pipedrive.com".
export function pipedriveHost(domain) {
  const d = String(domain || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/\.pipedrive\.com$/i, '');
  return d ? `${d}.pipedrive.com` : '';
}
