// Uploads must stop before R2 passes the free tier, even when they arrive together.
import { SQL_SCRIPT_SEPARATOR } from '../helpers/sql.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

import { onRequest as upload } from '../../../functions/api/upload.js';

const CAP = 8_000_000_000;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const SIZE = 1000;

const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true,
  script: 'export default { fetch() { return new Response("local test"); } }',
  compatibilityDate: '2026-01-01',
  d1Databases: ['DB'],
}));

try {
  const db = await mf.getD1Database('DB');
  const statements = sql => sql.split(/\r?\n/).filter(line => !line.trimStart().startsWith('--')).join('\n')
    .split(SQL_SCRIPT_SEPARATOR).map(statement => statement.trim()).filter(Boolean);
  const run = async path => db.batch(statements(await readFile(new URL(path, import.meta.url), 'utf8')).map(s => db.prepare(s)));

  const stored = [];
  const env = { tear_of_god_db: db, STORAGE: { async put(key) { stored.push(key); } } };
  const send = user => {
    const bytes = new Uint8Array(SIZE);
    bytes.set(PNG);
    const form = new FormData();
    form.set('file', new File([bytes], 'a.png', { type: 'image/png' }));
    return upload({ request: new Request('http://local/api/upload', { method: 'POST', body: form }), env, data: { user: { id: user } } });
  };
  const used = () => db.prepare('SELECT bytes FROM storage_usage WHERE id = 1').first('bytes');

  // The migration for existing databases and the fresh schema must both work.
  for (const source of ['../../../migrations-active/0030_storage_usage.sql', '../../../schema.sql']) {
    await db.prepare('DROP TABLE IF EXISTS storage_usage').run();
    stored.length = 0;
    await run(source);

    assert.equal((await send(`first-${source}`)).status, 200);
    assert.equal(await used(), SIZE, 'a stored file is counted');

    // Room for exactly one more file.
    await db.prepare('UPDATE storage_usage SET bytes = ? WHERE id = 1').bind(CAP - SIZE).run();
    const results = await Promise.all([send(`a-${source}`), send(`b-${source}`)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 507]);
    assert.equal(stored.length, 2, 'the rejected upload never reaches R2');
    assert.equal(await used(), CAP);
  }

  // Without the counter table, nothing is written to R2.
  await db.prepare('DROP TABLE storage_usage').run();
  stored.length = 0;
  assert.equal((await send('no-table')).status, 500);
  assert.equal(stored.length, 0);

  console.log('Upload storage cap: counted, stops at 8 GB under concurrency, and fails closed.');
} finally {
  await mf.dispose();
}
