// All registrations live in ONE private Vercel Blob (users.json) to stay far below Hobby op limits.
import { get, put } from '@vercel/blob';
import { createHash } from 'node:crypto';

const PATH = 'money-hop/users.json';
export const MAX_USERS = 5000;

export const userId = (token) => createHash('sha256').update(token).digest('hex').slice(0, 32);

export async function load() {
  const res = await get(PATH, { access: 'private', useCache: false }).catch((e) => {
    if (String(e?.message || e).includes('not found')) return null;
    throw e;
  });
  if (!res || res.statusCode !== 200) return { users: {}, etag: null };
  const text = await new Response(res.stream).text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  return { users: data.users || {}, etag: res.blob.etag };
}

export async function save(users, etag) {
  await put(PATH, JSON.stringify({ users, savedAt: new Date().toISOString() }), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    ...(etag ? { ifMatch: etag } : {}),
  });
}

/** Read-modify-write with optimistic concurrency (retries on ETag conflicts). */
export async function mutate(fn) {
  for (let i = 0; i < 4; i++) {
    const { users, etag } = await load();
    const changed = await fn(users);
    if (!changed) return users;
    try {
      await save(users, etag);
      return users;
    } catch (e) {
      if (i === 3) throw e;
      await new Promise((r) => setTimeout(r, 150 * (i + 1)));
    }
  }
}
