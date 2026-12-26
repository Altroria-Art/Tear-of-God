// Searches and long lists stop at a site-wide daily row total, so the rest of the site keeps working.
import assert from 'node:assert/strict';
import { memoryCache, openLocalApi } from '../helpers/local-api.mjs';
import { onRequestGet as boards } from '../../../functions/api/discover-boards.js';
import { onRequestGet as hashtags } from '../../../functions/api/hashtags.js';
import { onRequestGet as templates } from '../../../functions/api/templates.js';
import { onRequest as rankings } from '../../../functions/api/rankings.js';
import { onRequest as users } from '../../../functions/api/users.js';

const { db, call, close } = await openLocalApi();
try {
  const range = n => `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ${n})`;
  await db.batch([
    db.prepare(`${range(60)} INSERT INTO profiles (id, username) SELECT 'u' || n, 'U' || n FROM seq`),
    db.prepare(`${range(20)} INSERT INTO templates (id, creator_id, title, hashtags, tiers) SELECT 't' || n, 'u1', 'Topic ' || n, '#food', '[]' FROM seq`),
    db.prepare(`${range(60)} INSERT INTO rankings (id, title, user_id, template_id, hashtags) SELECT 'r' || n, 'Rank', 'u' || n, 't' || (1 + n % 20), '#food' FROM seq`),
    db.prepare(`${range(10)} INSERT INTO ranking_items (id, ranking_id, item_id, tier, position) SELECT r.id || '-' || n, r.id, 'item' || n, 'S', n - 1 FROM seq JOIN rankings r`),
  ]);
  globalThis.caches = { default: memoryCache() };
  const counter = async () => (await db.prepare("SELECT attempts FROM auth_attempts WHERE key LIKE 'heavy-rows:%'").first())?.attempts ?? 0;

  // The real cost is charged, so the cap still holds when the tables grow.
  const list = await call(rankings, 'GET', '/api/rankings?limit=50');
  assert.equal(list.status, 200);
  assert.equal(list.body.data.length, 50);
  assert.ok(list.reads > 500, `fixture should be a large read, got ${list.reads}`);
  const charged = await counter();
  assert.ok(Math.abs(charged - list.reads) <= 5, `charged ${charged} for ${list.reads} rows`);
  await call(templates, 'GET', '/api/templates?limit=3&q=topic');
  assert.ok(await counter() > charged, 'a search is added to the same total');
  const beforeHit = await counter();
  assert.equal((await call(templates, 'GET', '/api/templates?limit=3&q=topic')).status, 200);
  assert.equal(await counter(), beforeHit, 'a cached answer is free');

  await db.prepare("UPDATE auth_attempts SET attempts = 3000000 WHERE key LIKE 'heavy-rows:%'").run();
  for (const [handler, path] of [
    [templates, '/api/templates?limit=3&q=other'], [templates, '/api/templates?suggest=1&q=to&limit=5'],
    [hashtags, '/api/hashtags?q=fo'], [hashtags, '/api/hashtags?suggest=1&q=fo'],
    [boards, '/api/discover-boards?ids=t1,t2'], [rankings, '/api/rankings?hashtag=food'], [users, '/api/users?id=u1&fields=similar'],
  ]) {
    const result = await call(handler, 'GET', path);
    assert.equal(result.status, 429, path);
    assert.equal(result.body.code, 'DAILY_SEARCH_LIMIT', path);
    const wait = Number(result.headers.get('Retry-After'));
    assert.ok(wait > 0 && wait <= 86400, path);
    assert.ok(result.reads < 20, `${path} still read ${result.reads} rows`);
  }
  assert.equal(await counter(), 3000000, 'refused searches add nothing');

  for (const [handler, path] of [
    [templates, '/api/templates?limit=3&q=topic'], [templates, '/api/templates?id=t1'], [rankings, '/api/rankings?feed_type=trending&limit=3'],
    [rankings, '/api/rankings?id=r1'], [rankings, '/api/rankings?author_id=u1'], [users, '/api/users?id=u1'],
  ]) assert.equal((await call(handler, 'GET', path)).status, 200, `${path} keeps working`);

  await db.prepare("UPDATE auth_attempts SET key = 'heavy-rows:2000-01-01' WHERE key LIKE 'heavy-rows:%'").run();
  assert.equal((await call(templates, 'GET', '/api/templates?limit=3&q=other')).status, 200, 'a new day starts from zero');
  console.log(JSON.stringify({ listReads: list.reads, charged }));
} finally { await close(); }
