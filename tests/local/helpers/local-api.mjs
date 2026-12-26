// Local D1 + the real middleware, for tests that call API handlers the way a browser does.
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { SQL_SCRIPT_SEPARATOR } from './sql.mjs';
import { onRequest as middleware } from '../../../functions/api/_middleware.js';
import { createSession } from '../../../functions/lib/session.js';

export async function openLocalApi() {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true,
    script: 'export default { fetch() { return new Response("local test"); } }',
    compatibilityDate: '2026-01-01', d1Databases: ['DB'] }));
  const db = await mf.getD1Database('DB');
  const schema = await readFile(new URL('../../../schema.sql', import.meta.url), 'utf8');
  await db.batch(schema.split(SQL_SCRIPT_SEPARATOR).map(sql => db.prepare(sql)));

  const io = { reads: 0 };
  const count = result => { io.reads += result.meta?.rows_read || 0; return result; };
  const trace = statement => ({ statement, bind: (...args) => trace(statement.bind(...args)),
    all: async () => count(await statement.all()), run: async () => count(await statement.run()),
    first: async () => count(await statement.all()).results[0] ?? null });
  const traced = { prepare: sql => trace(db.prepare(sql)),
    batch: async list => { const results = await db.batch(list.map(item => item.statement)); results.forEach(count); return results; } };
  const env = { tear_of_god_db: traced, APP_ENV: 'production', NOTIFICATION_UNREAD_COUNTS: 'true', TEMPLATE_USAGE_COUNTERS: 'true' };

  const cookies = new Map();
  async function call(handler, method, path, { body, as, ip = '192.0.2.1', headers = {} } = {}) {
    if (as && !cookies.has(as)) cookies.set(as, (await createSession(new Request('https://test/'), db, as)).split(';')[0]);
    const request = new Request('https://test' + path, { method, body: body && JSON.stringify(body), headers: {
      'CF-Connecting-IP': ip, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(as ? { Cookie: cookies.get(as) } : {}), ...headers } });
    const waiting = [];
    const context = { request, env, data: {}, waitUntil: promise => waiting.push(promise), next: () => handler(context) };
    io.reads = 0;
    const response = await middleware(context);
    await Promise.all(waiting);
    return { status: response.status, body: await response.json(), reads: io.reads, headers: response.headers };
  }
  return { db, env, call, close: () => mf.dispose() };
}

// In-memory stand-in for the Workers Cache API.
export function memoryCache() {
  const entries = new Map();
  return { entries, match: async key => entries.get(key.url)?.clone(),
    put: async (key, response) => { entries.set(key.url, response.clone()); },
    delete: async key => entries.delete(key.url) };
}
