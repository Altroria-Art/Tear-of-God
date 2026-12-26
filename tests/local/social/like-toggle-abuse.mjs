// Pressing like again and again must not inflate notifications or keep a post at the top.
import assert from 'node:assert/strict';
import { openLocalApi } from '../helpers/local-api.mjs';
import { onRequest as votes } from '../../../functions/api/votes.js';

const { db, call, close } = await openLocalApi();
try {
  const OLD = '2026-01-01 00:00:00';
  await db.batch([
    db.prepare("INSERT INTO profiles (id, username) VALUES ('author', 'A'), ('fan', 'F'), ('friend', 'R')"),
    db.prepare("INSERT INTO rankings (id, title, user_id, last_activity_at) VALUES ('one', '1', 'author', ?1), ('two', '2', 'author', ?1)").bind(OLD),
  ]);
  const vote = (as, rankingId, voteType) => call(votes, 'POST', '/api/votes', { as, body: { rankingId, voteType } });
  const digest = () => db.prepare("SELECT aggregate_count, is_read FROM notifications WHERE type = 'like_digest'").first();
  const activity = async id => (await db.prepare('SELECT last_activity_at FROM rankings WHERE id = ?').bind(id).first()).last_activity_at;

  await vote('author', 'one', 'like');
  assert.equal(await activity('one'), OLD, 'liking your own post does not lift it');
  assert.equal(await digest(), null);

  await vote('fan', 'one', 'like');
  assert.notEqual(await activity('one'), OLD, 'a real like still lifts the post');
  await db.prepare("UPDATE notifications SET is_read = 1, read_at = CURRENT_TIMESTAMP").run();
  await db.prepare("UPDATE rankings SET last_activity_at = ? WHERE id = 'one'").bind(OLD).run();
  for (let i = 0; i < 5; i++) { await vote('fan', 'one', null); await vote('fan', 'one', 'like'); }
  assert.deepEqual(await digest(), { aggregate_count: 1, is_read: 1 }, 'one fan counts once and does not notify again');
  assert.equal(await activity('one'), OLD, 'repeating a like does not lift the post again');

  await vote('friend', 'one', 'like');
  await vote('fan', 'two', 'like');
  assert.deepEqual(await digest(), { aggregate_count: 3, is_read: 0 }, 'new likes still add up and notify');
} finally { await close(); }
