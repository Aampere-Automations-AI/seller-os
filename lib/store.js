// Where the daily jobs keep their state and snapshots: a private Vercel Blob store in production,
// a local folder (SOS_STATE_DIR) for development. Server-side only.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { errText, log } from './log';

const PREFIX = 'seller-os/';

// Vercel connects a store in one of two ways: a read-write token, or BLOB_STORE_ID plus the short-lived OIDC token
// Vercel gives each request (the Blob SDK picks that up by itself). Either one is enough.
export function blobConnected() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

export function storeConfigured() {
  return Boolean(process.env.SOS_STATE_DIR || blobConnected());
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
  if (!blobConnected()) return null;
  const { get } = await import('@vercel/blob');
  let res;
  try {
    res = await get(PREFIX + name, { access: 'private', useCache: false });
  } catch (e) {
    if (e && e.name === 'BlobNotFoundError') return null;
    log('store.read_failed', { file: name, error: errText(e), kind: e && e.name }, 'error');
    throw new Error(`Blob store: reading ${name} failed (${errText(e)})`);
  }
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
  if (!blobConnected()) throw new Error('No snapshot store: connect a Vercel Blob store (BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN).');
  const { put } = await import('@vercel/blob');
  try {
    await put(PREFIX + name, body, { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 });
  } catch (e) {
    // A store created as "public" refuses private files: create a private store and connect that one instead.
    log('store.write_failed', { file: name, bytes: body.length, error: errText(e), kind: e && e.name }, 'error');
    throw new Error(`Blob store: writing ${name} failed (${errText(e)})`);
  }
  log('store.written', { file: name, bytes: body.length });
}
