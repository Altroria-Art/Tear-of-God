// Comparing from someone's post compares with that person, and reuses the ranking the viewer already has.
import assert from 'node:assert/strict';
import { openLocalApi } from '../helpers/local-api.mjs';
import { onRequestGet, onRequestPost } from '../../../functions/api/duels.js';

const { db, call, close } = await openLocalApi();
const TIERS = JSON.stringify(['S', 'A', 'B'].map(label => ({ label, color: '#f87171' })));
const run = sql => db.prepare(sql).run();
const count = async (table, where = '1=1') => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).first()).n;
async function addRanking(id, user, [x, y], template = 'topic') {
  await run(`INSERT INTO rankings (id, template_id, user_id, title) VALUES ('${id}', '${template}', '${user}', 'Rank')`);
  await run(`INSERT INTO ranking_items (id, ranking_id, item_id, tier, position) VALUES ('${id}-x', '${id}', 'x', '${x}', 0), ('${id}-y', '${id}', 'y', '${y}', 1)`);
  await run(`INSERT INTO template_user_contributions (template_id, user_id, current_ranking_id, cooldown_until, last_contributed_at)
    VALUES ('${template}', '${user}', '${id}', datetime(CURRENT_TIMESTAMP, '+7 days'), CURRENT_TIMESTAMP)`);
}
const compare = (user, body) => call(onRequestPost, 'POST', '/api/duels', { as: user, body: { template_id: 'topic', ...body } });

try {
  await run("INSERT INTO profiles (id, username, email) VALUES ('owner','owner','o@example.test'), ('mind','mind','m@example.test'), ('beam','beam','b@example.test'), ('new','new','n@example.test')");
  for (const id of ['topic', 'other']) {
    await run(`INSERT INTO templates (id, creator_id, title, hashtags, tiers) VALUES ('${id}', 'owner', 'Topic', '#x', '${TIERS}')`);
    await run(`INSERT INTO template_items (id, template_id, item_id, tier, position) VALUES ('${id}-1','${id}','x','B',0), ('${id}-2','${id}','y','B',1)`);
  }
  await addRanking('r-owner', 'owner', ['B', 'B']);
  await addRanking('r-mind', 'mind', ['S', 'A']);
  await addRanking('r-beam', 'beam', ['S', 'A']);
  await addRanking('r-elsewhere', 'mind', ['S', 'A'], 'other');

  // Beam ranked this topic today, so a second post is blocked, but comparing is not.
  const before = { rankings: await count('rankings'), uses: (await db.prepare("SELECT use_count AS n FROM templates WHERE id='topic'").first()).n };
  const first = await compare('beam', { opponent_ranking_id: 'r-mind' });
  assert.equal(first.status, 201);
  assert.equal(first.body.data.owner_id, 'mind', 'the opponent is the author of the post, not of the topic');
  assert.equal(first.body.data.similarity_score, 100);
  assert.equal(first.body.data.ranking_id, 'r-beam');
  assert.equal(await count('rankings'), before.rankings, 'no second post is made');
  assert.equal((await db.prepare("SELECT use_count AS n FROM templates WHERE id='topic'").first()).n, before.uses);
  assert.equal(await count('notifications', "type='duel' AND user_id='mind' AND actor_id='beam'"), 1);

  // Pressing again shows the same result instead of notifying again.
  const again = await compare('beam', { opponent_ranking_id: 'r-mind' });
  assert.equal(again.status, 200);
  assert.equal(again.body.data.id, first.body.data.id);
  assert.equal(await count('duels'), 1);
  assert.equal(await count('notifications', "type='duel'"), 1);

  const view = await call(onRequestGet, 'GET', `/api/duels?id=${first.body.data.id}`);
  assert.equal(view.body.data.owner.username, 'mind');
  assert.equal(view.body.data.comparison.matched_items, 2);

  // From the topic page there is no post, so the opponent is still the topic owner.
  const withOwner = await compare('beam', {});
  assert.equal(withOwner.body.data.owner_id, 'owner');
  assert.ok(withOwner.body.data.similarity_score < 100);

  // The topic owner can compare with someone else's post, but nobody with themselves.
  assert.equal((await compare('owner', { opponent_ranking_id: 'r-mind' })).status, 201);
  assert.equal((await compare('mind', { opponent_ranking_id: 'r-mind' })).status, 400);

  // Without a ranking of their own, people rank first and then get the comparison.
  const missing = await compare('new', { opponent_ranking_id: 'r-mind' });
  assert.equal(missing.status, 409);
  assert.equal(missing.body.code, 'RANKING_REQUIRED');
  const items = [{ item_id: 'x', tier: 'S' }, { item_id: 'y', tier: 'A' }];
  const ranked = await compare('new', { opponent_ranking_id: 'r-mind', items });
  assert.equal(ranked.status, 201);
  assert.equal(ranked.body.data.owner_id, 'mind');
  assert.equal((await compare('new', { opponent_ranking_id: 'r-mind', items })).status, 409, 'posting twice in a week stays blocked');

  assert.equal((await compare('beam', { opponent_ranking_id: 'r-elsewhere' })).status, 404, 'a post from another topic is refused');
  assert.equal((await compare('beam', { opponent_ranking_id: 'nope' })).status, 404);

  // Once the other post is deleted, the topic owner's placements must not be shown as theirs.
  await run("UPDATE template_user_contributions SET current_ranking_id = NULL WHERE user_id = 'mind'").catch(() => {});
  await run("DELETE FROM rankings WHERE id = 'r-mind'");
  const deleted = await call(onRequestGet, 'GET', `/api/duels?id=${first.body.data.id}`);
  assert.equal(deleted.status, 200);
  assert.ok(deleted.body.data.comparison.details.every(item => item.tierB === null));
  assert.equal(deleted.body.data.similarity_score, 100, 'the saved score stays');
  console.log('duel-opponent: ok');
} finally {
  await close();
}
