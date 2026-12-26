// Text that is not one of the topic's items must never reach its community average.
import assert from 'node:assert/strict';
import { openLocalApi } from '../helpers/local-api.mjs';
import { onRequest as rankings } from '../../../functions/api/rankings.js';
import { onRequestPost as duel } from '../../../functions/api/duels.js';
import { onRequestGet as templates } from '../../../functions/api/templates.js';

const { db, call, close } = await openLocalApi();
try {
  await db.batch([
    db.prepare("INSERT INTO profiles (id, username) VALUES ('owner', 'O'), ('a', 'A'), ('b', 'B')"),
    db.prepare("INSERT INTO templates (id, creator_id, title, tiers) VALUES ('t', 'owner', 'Noodles', ?)").bind(JSON.stringify([{ id: 's', label: 'S', color: 'red' }])),
    db.prepare("INSERT INTO template_items (id, template_id, item_id, tier, position) VALUES ('1', 't', 'Ramen', 'S', 0), ('2', 't', 'Udon', 'S', 1)"),
  ]);
  const place = (...names) => names.map((item_id, position) => ({ item_id, tier: 'S', position }));
  const publish = (as, items) => call(rankings, 'POST', '/api/rankings', { as, body: { payload: { title: 'x', template_id: 't' }, items } });
  const challenge = (as, items) => call(duel, 'POST', '/api/duels', { as, body: { template_id: 't', items } });

  assert.equal((await publish('a', place('Ramen', 'Something rude'))).status, 400);
  assert.equal((await challenge('b', place('Something rude'))).status, 400);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM rankings').first()).n, 0, 'nothing is saved');

  assert.equal((await publish('a', place('Ramen'))).status, 201, 'ranking only some items stays allowed');
  assert.equal((await challenge('b', place('Udon', 'Ramen'))).status, 201);
  const { body } = await call(templates, 'GET', '/api/templates?id=t');
  assert.deepEqual(body.data.community_average.tiers[0].items.map(item => item.name).sort(), ['Ramen', 'Udon']);
} finally { await close(); }
