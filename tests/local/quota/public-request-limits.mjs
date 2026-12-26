// Anonymous requests must not be able to use up the daily D1 read/write allowance cheaply.
import assert from 'node:assert/strict';
import { memoryCache, openLocalApi } from '../helpers/local-api.mjs';
import { consumeHeavyRead } from '../../../functions/lib/request-guard.js';
import { onRequestPost as analytics } from '../../../functions/api/analytics.js';
import { onRequestGet as hashtags } from '../../../functions/api/hashtags.js';
import { onRequestGet as pulse } from '../../../functions/api/discover-pulse.js';
import { onRequestGet as templates } from '../../../functions/api/templates.js';
import { onRequest as rankings } from '../../../functions/api/rankings.js';

const { db, call, close } = await openLocalApi();
try {
  const tiers = JSON.stringify([{ id: 's', label: 'S', color: 'red' }, { id: 'a', label: 'A', color: 'blue' }]);
  const range = n => `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ${n})`;
  // 40 people ranked the same 10-item topic; 200 more people ranked other topics.
  await db.batch([
    db.prepare(`${range(240)} INSERT INTO profiles (id, username) SELECT 'u' || n, 'U' || n FROM seq`),
    db.prepare(`${range(20)} INSERT INTO templates (id, creator_id, title, hashtags, tiers) SELECT 't' || n, 'u1', 'Topic ' || n, '#food', ? FROM seq`).bind(tiers),
    db.prepare(`${range(240)} INSERT INTO rankings (id, title, user_id, template_id, hashtags) SELECT 'r' || n, 'Rank', 'u' || n, CASE WHEN n <= 40 THEN 't1' ELSE 't' || (2 + n % 19) END, '#food' FROM seq`),
    db.prepare(`INSERT INTO template_user_contributions (template_id, user_id, current_ranking_id, cooldown_until, last_contributed_at) SELECT template_id, user_id, id, datetime('now', '+7 days'), CURRENT_TIMESTAMP FROM rankings`),
    db.prepare(`${range(10)} INSERT INTO ranking_items (id, ranking_id, item_id, tier, position) SELECT r.id || '-' || n, r.id, 'item' || n, 'S', n - 1 FROM seq JOIN rankings r`),
    db.prepare(`INSERT INTO ranking_item_scores (id, ranking_id, template_id, item_id, tier_index, score) SELECT ri.id, r.id, r.template_id, ri.item_id, 0, 2 FROM ranking_items ri JOIN rankings r ON r.id = ri.ranking_id`),
  ]);

  // Cost follows the topic's own rankings, not topic rankings x every contributor on the site.
  const detail = await call(templates, 'GET', '/api/templates?id=t1');
  assert.equal(detail.body.data.community_average.tiers[0].items.length, 10);
  assert.equal(detail.body.data.community_average.tiers[0].items[0].votes, 40);
  assert.ok(detail.reads < 1500, `topic page read ${detail.reads} rows`);
  const period = await call(templates, 'GET', '/api/templates?id=t1&days=7');
  assert.equal(period.body.data.has_community_average_all_time, true);
  assert.ok(period.reads < 1500, `topic page with a period read ${period.reads} rows`);
  const list = await call(rankings, 'GET', '/api/rankings?template_id=t1&limit=5&sort=recent');
  assert.equal(list.body.data[0].stats.communityDisagreement, 0);
  assert.ok(list.reads < 1500, `ranking list read ${list.reads} rows`);

  const cache = memoryCache();
  globalThis.caches = { default: cache };
  const noise = '&x=' + crypto.randomUUID();
  const warmUp = await call(hashtags, 'GET', '/api/hashtags?limit=30');
  assert.ok(warmUp.reads > 0);
  assert.equal((await call(hashtags, 'GET', '/api/hashtags?limit=30' + noise)).reads, 0, 'unknown parameters share the cached hashtag list');
  assert.deepEqual((await call(hashtags, 'GET', '/api/hashtags?limit=30' + noise)).body, warmUp.body);
  assert.equal((await call(hashtags, 'GET', '/api/hashtags?limit=30&q=nothing')).body.data.length, 0, 'real filters still get their own entry');
  await call(pulse, 'GET', '/api/discover-pulse?window=week');
  assert.equal((await call(pulse, 'GET', '/api/discover-pulse?window=week', { headers: { 'Cache-Control': 'no-cache' } })).reads, 0, 'a request header cannot skip the shared cache');

  // One address searching endlessly is stopped; its neighbours and cached pages are not.
  const search = i => call(templates, 'GET', `/api/templates?fields=meta&limit=3&q=zz${i}`, { ip: '198.51.100.7' });
  assert.equal((await search(0)).status, 200);
  // Most of the 600 are used up directly: each real search costs a slow round trip to local D1.
  const caller = new Request('https://test/', { headers: { 'CF-Connecting-IP': '198.51.100.7' } });
  for (let i = 0; i < 598; i++) consumeHeavyRead(caller);
  assert.equal((await search(1)).status, 200, 'the 600th uncached search is still answered');
  assert.equal((await search(2)).status, 429, 'endless uncached searches are limited');
  assert.equal((await call(rankings, 'GET', '/api/rankings?hashtag=food&limit=12', { ip: '198.51.100.7' })).status, 429, 'the expensive endpoints share one allowance');
  assert.equal((await call(hashtags, 'GET', '/api/hashtags?limit=30', { ip: '198.51.100.7' })).status, 200, 'cached answers stay available');
  assert.equal((await call(templates, 'GET', '/api/templates?fields=meta&limit=3&q=other', { ip: '198.51.100.8' })).status, 200);

  // Many addresses together stay under one daily total, well below 100,000 written rows.
  const events = () => ({ events: Array.from({ length: 20 }, () => ({ event_id: crypto.randomUUID(), session_id: 's', event_name: 'feed_view' })) });
  const send = i => call(analytics, 'POST', '/api/analytics', { ip: `203.0.113.${i}`, body: events() });
  await send(0);
  // Pretend most of the day's 8,000 events already arrived; 40 of these 100 still fit.
  const moved = await db.prepare("UPDATE auth_attempts SET attempts = 7960 WHERE key LIKE 'analytics:%' AND attempts = 20").run();
  assert.equal(moved.meta.changes, 1, 'one counter for the whole site');
  const results = await Promise.all([1, 2, 3, 4, 5].map(send));
  assert.ok(results.every(result => result.status === 202), 'visitors never see an analytics failure');
  const { stored } = await db.prepare('SELECT COUNT(*) AS stored FROM analytics_events').first();
  assert.equal(stored, 60);
  console.log(JSON.stringify({ detail: detail.reads, period: period.reads, list: list.reads, stored }));
} finally { await close(); }
