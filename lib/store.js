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

// Why the store refuses us, for /api/status. The Blob SDK drops the text of a failed read, so this repeats the same
// read-only request and returns Vercel's own message. Never returns the store ID or a token.
export async function probeStore(oidcToken) {
  const rw = process.env.BLOB_READ_WRITE_TOKEN;
  const raw = process.env.BLOB_STORE_ID || (rw || '').split('_')[3];
  const token = (process.env.BLOB_STORE_ID && oidcToken) || rw;
  if (process.env.SOS_STATE_DIR || !raw) return null;
  if (!token) return { error: 'no OIDC token on this request and no BLOB_READ_WRITE_TOKEN' };
  const id = raw.trim().replace(/^store_/, '');
  const clean = (t) => t.replaceAll(token, '<token>').replace(new RegExp(id, 'gi'), '<store>').slice(0, 200);
  const ask = async (access, query) => {
    try {
      const res = await fetch(`https://${id}.${access}.blob.vercel-storage.com/${PREFIX}pipedrive.json${query}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
      // A file that does exist is never echoed: only the message of a refusal.
      return res.ok ? { status: res.status } : { status: res.status, message: clean(await res.text()) };
    } catch (e) {
      return { error: clean(errText(e)) };
    }
  };
  const listed = async () => {
    try {
      const { list } = await import('@vercel/blob');
      const r = await list({ limit: 1 });
      return { ok: true, empty: r.blobs.length === 0 };
    } catch (e) {
      return { error: clean(errText(e)) };
    }
  };
  const [read, readCached, asPublic, listing] = await Promise.all([ask('private', '?cache=0'), ask('private', ''), ask('public', ''), listed()]);
  return { read, readCached, asPublic, listing };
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
