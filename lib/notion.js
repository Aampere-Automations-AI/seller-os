// Server-side Notion access: open Seller Funnel tickets from Aampere Work Items. Read-only.
// Priority is never written here; see docs/PRIORITIZATION.md.
import { readFile } from 'node:fs/promises';

const NOTION_VERSION = '2025-09-03';
const DONE = ['Done', 'Resolved - Monitoring', 'Resolved - External Issue', 'Deferred', 'Cancelled - Duplicate', 'Cancelled - Withdrawn', 'Cancelled - Cannot Reproduce', 'Resolved - Non-Issue'];

export function notionConfigured() {
  return Boolean(process.env.NOTION_TOKEN || process.env.NOTION_FIXTURES_FILE);
}

const text = (p) => (p && (p.title || p.rich_text) ? (p.title || p.rich_text).map((t) => t.plain_text).join('') : '');
const num = (p) => (p && typeof p.number === 'number' ? p.number : null);

function fromApi(page) {
  const p = page.properties || {};
  return {
    id: p['Ticket ID'] && p['Ticket ID'].unique_id ? p['Ticket ID'].unique_id.number : null,
    title: text(p.Title),
    type: p['Work Type'] && p['Work Type'].select ? p['Work Type'].select.name : null,
    status: p.Status && p.Status.status ? p.Status.status.name : null,
    priority: p.Priority && p.Priority.select ? p.Priority.select.name : null,
    r: num(p.Reach), i: num(p.Impact), c: num(p.Confidence), e: num(p.Effort),
    edited: page.last_edited_time,
    url: page.url,
  };
}

// Fixture rows are in the shape the Notion connector's SQL mode returns.
function fromFixture(row) {
  return {
    id: row['Ticket ID'], title: row.Title, type: row['Work Type'], status: row.Status, priority: row.Priority,
    r: row.Reach, i: row.Impact, c: row.Confidence, e: row.Effort,
    edited: String(row['Last Edited']).replace(' ', 'T'), url: row.url,
  };
}

export async function openSellerFunnelTickets() {
  if (process.env.NOTION_FIXTURES_FILE) {
    return JSON.parse(await readFile(process.env.NOTION_FIXTURES_FILE, 'utf8')).results.map(fromFixture);
  }
  const ds = process.env.NOTION_WORK_ITEMS_DATA_SOURCE_ID || '867a712c-bbd7-4b58-ac74-ba810928ddbd';
  const filter = {
    and: [
      { property: 'Product Area', multi_select: { contains: 'Seller Funnel' } },
      { or: [{ property: 'Work Type', select: { equals: 'Feature Request' } }, { property: 'Work Type', select: { equals: 'Incident' } }] },
      ...DONE.map((s) => ({ property: 'Status', status: { does_not_equal: s } })),
    ],
  };
  const out = [];
  let cursor;
  for (let page = 0; page < 5; page++) {
    const res = await fetch(`https://api.notion.com/v1/data_sources/${ds}/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ filter, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Notion query failed: ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
    const json = await res.json();
    out.push(...json.results.map(fromApi));
    if (!json.has_more) break;
    cursor = json.next_cursor;
  }
  return out;
}
