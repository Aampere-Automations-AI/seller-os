// Where the daily jobs keep their state and snapshots: a private Vercel Blob store in production,
// a local folder (SOS_STATE_DIR) for development. Server-side only.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const PREFIX = 'seller-os/';

export function storeConfigured() {
  return Boolean(process.env.SOS_STATE_DIR || process.env.BLOB_READ_WRITE_TOKEN);
}

export async function readState(name) {
  if (process.env.SOS_STATE_DIR) {
    try {
      return JSON.parse(await readFile(path.join(process.env.SOS_STATE_DIR, name), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  const { get } = await import('@vercel/blob');
  const res = await get(PREFIX + name, { access: 'private', useCache: false });
  if (!res || !res.stream) return null;
  return JSON.parse(await new Response(res.stream).text());
}

export async function writeState(name, data) {
  const body = JSON.stringify(data);
  if (process.env.SOS_STATE_DIR) {
    await mkdir(process.env.SOS_STATE_DIR, { recursive: true });
    await writeFile(path.join(process.env.SOS_STATE_DIR, name), body);
    return;
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('No snapshot store: connect a Vercel Blob store (BLOB_READ_WRITE_TOKEN).');
  const { put } = await import('@vercel/blob');
  await put(PREFIX + name, body, { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 });
}
