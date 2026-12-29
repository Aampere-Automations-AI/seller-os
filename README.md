# Seller OS

Aampere's seller journey dashboard: one view of how sellers arrive, move through the Seller Funnel, get to a sale and come back. The single goal is **increase conversion rate**, measured by two key metrics (see `docs/BUSINESS_CONTEXT.md`).

**Status:** v0. Both screens are live as a Next.js app on **sample data**. No data source is wired up yet.

| Route | Screen | Size |
| --- | --- | --- |
| `/` | Home: search bar, Top insights, Top priorities, Key numbers | 1440×1080, scaled to fit |
| `/wall?kiosk=1` | Wall display without the left nav, for the office TV |
| `/wall` | Wall display: rotating tabs (Overview river, 1 Arrival, 2a M1, 2b M2, 3 Bring back, 4 To the sale) | 1920×1080, scaled to fit |

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build, same as Vercel
```

Node 20 or newer.

## How the code is organised

```
app/                 Next.js App Router pages (/ and /wall)
components/Home.jsx  Home screen       (generated from design/Home.dc.html)
components/Wall.jsx  Wall display      (generated from design/Main.dc.html)
components/Fit.js    Scales a fixed-size screen to the window
lib/dc.js            Tiny runtime for the design files' logic classes
design/              Source designs from the Claude Design canvas
scripts/dc_to_jsx.py Converts a design file into a React component
docs/                Business context, metric dictionary, prioritization
public/fonts/        Inter (Aampere Design System)
.env.example         Every credential the live version will need
```

### Changing a screen

Two ways, pick one per change:

1. **Edit the design, then regenerate** (keeps the canvas and the app in sync): update `design/*.dc.html` (or copy it back from the canvas), then run `npm run gen`.
2. **Edit `components/*.jsx` directly** for code-only changes. Note that the next `npm run gen` overwrites the file, so either port the change back to the design file or stop regenerating that screen.

## Deploy on Vercel

One-time setup:

1. In Vercel, **Add New → Project → Import** `Aampere-Automations-AI/seller-os`. Framework preset: Next.js. No build settings to change.
2. **Settings → Deployment Protection**: turn on Vercel Authentication (or password protection) so only Aampere people can open it. The wall screen needs a signed-in browser or a protection bypass link.
3. **Settings → Environment Variables**: add the keys below, for Production and Preview.

### Environment variables

Add these in Vercel, never in the repo and never in a chat. Values that are not secret are already filled in `.env.example`.

| Variable | Value | Where to get it |
| --- | --- | --- |
| `POSTHOG_HOST` | `https://eu.posthog.com` | Fixed |
| `POSTHOG_PROJECT_ID` | `160477` | Fixed ("Website + Funnel") |
| `POSTHOG_PERSONAL_API_KEY` | `phx_...` | PostHog → Settings → Personal API keys → Create. Scope it to the project "Website + Funnel" only, with read access for Query, Endpoint and Insight. Nothing else. |
| `PIPEDRIVE_COMPANY_DOMAIN` | the `xyz` in `xyz.pipedrive.com` | Your Pipedrive URL |
| `PIPEDRIVE_API_TOKEN` | token | Pipedrive → profile → Personal preferences → API. The token has all the rights of its user, so ideally use a dedicated user and check with Lukas or Marco (API quota). Seller OS only reads. |
| `NOTION_TOKEN` | `ntn_...` | notion.so/profile/integrations → New integration "Seller OS" (internal, Aampere workspace). Capabilities: Read content, Update content, Insert content, Insert comments; no user information. Then open **Aampere Work Items** and **💡 Insights Repository** → ••• → Connections → add "Seller OS". |
| `NOTION_*_DATABASE_ID`, `NOTION_*_DATA_SOURCE_ID` | prefilled | Already in `.env.example` |
| `ANTHROPIC_API_KEY` | `sk-ant-...` | console.anthropic.com → API keys, in Aampere's organization. Set a monthly spend limit on that workspace. |
| `CRON_SECRET` | random, 32+ characters | Run `openssl rand -hex 32` or use a password generator |
| `BLOB_STORE_ID` or `BLOB_READ_WRITE_TOKEN` | set automatically, one is enough | Vercel → Storage → Create a Blob store (access: **private**) → connect it to this project for Production, then redeploy. New connections use OIDC and set `BLOB_STORE_ID`; older ones set `BLOB_READ_WRITE_TOKEN` |
| `ANTHROPIC_MODEL` | optional, default `claude-sonnet-5-5` | Model for the Home search bar |
| `SOS_ASK_DAILY_LIMIT` | optional, default `200` | Search questions answered per day |
| `PIPEDRIVE_DAILY_RECORD_BUDGET` | optional, default `900` | Records the daily Pipedrive join may read per run (capped at 950) |

After that:

- Every push to `main` deploys to production.
- Every pull request gets its own preview URL.

### Checking the daily job

- **`/api/status`** shows which settings this deployment sees (yes/no only, plus the Pipedrive domain), whether the Blob store works, which snapshot files exist, how far the Pipedrive matching got, the report of the last run and a plain list of problems. No tokens, listing IDs, deal IDs or personal data.
- **Vercel → Logs**: search `seller-os`. Every step of `/api/cron/daily` logs one JSON line (`cron.start`, `pipedrive.listings`, `pipedrive.match`, `pipedrive.saved`, `cron.finished`, and `*.failed` or `pipedrive.http_error` when something goes wrong). Vercel keeps runtime logs only briefly (about an hour on Hobby, a day on Pro), so the run report on `/api/status` is the lasting record.
- **Run it now** instead of waiting for 04:30 UTC: Vercel → Settings → Cron Jobs → Run, or `curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/cron/daily`.
- Environment variables only reach deployments made after they were added: redeploy after changing one.

### Working from Claude

A Claude session with this repo attached makes the change on a branch, runs `npm run build`, and opens a pull request. Check the Vercel preview link on the PR, then merge to ship. Commit author email for this repo: `alex.bansleben@gmail.com`.

## Next steps

See "Open items" in `CLAUDE.md`. In short: access control, then confirmed priority writes to Notion. Everything else is built: PostHog data, the daily Pipedrive and Notion syncs, insight logging and the search bar (see `CLAUDE.md`).
