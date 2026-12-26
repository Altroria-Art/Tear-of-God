// Email sign-up is not verified, so someone can register another person's address first.
// When the real owner arrives through Google, the earlier password and sessions must stop working.
import { SQL_SCRIPT_SEPARATOR } from '../helpers/sql.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

import { onRequest as auth } from '../../../functions/api/auth.js';
import { readSession, hashPassword } from '../../../functions/lib/session.js';

const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true,
  script: 'export default { fetch() { return new Response("local test"); } }',
  compatibilityDate: '2026-01-01',
  d1Databases: ['DB'],
}));
const originalFetch = globalThis.fetch;

try {
  const db = await mf.getD1Database('DB');
  const schema = (await readFile(new URL('../../../schema.sql', import.meta.url), 'utf8'))
    .split(/\r?\n/).filter(line => !line.trimStart().startsWith('--')).join('\n')
    .split(SQL_SCRIPT_SEPARATOR).map(statement => statement.trim()).filter(Boolean);
  await db.batch(schema.map(statement => db.prepare(statement)));

  const call = async body => {
    const request = new Request('http://localhost:8788/api/auth', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '127.0.0.7' }, body: JSON.stringify(body),
    });
    const response = await auth({ request, env: { tear_of_god_db: db }, data: {} });
    return { status: response.status, cookie: (response.headers.get('Set-Cookie') || '').split(';')[0], body: await response.json() };
  };
  const sessionOf = cookie => readSession(new Request('http://localhost/', { headers: { Cookie: cookie } }), db);
  const email = 'victim@example.test';
  let subject = 'google-victim';
  globalThis.fetch = async () => Response.json({ users: [{
    localId: subject, email, emailVerified: true, providerUserInfo: [{ providerId: 'google.com' }],
  }] });
  const google = () => call({ action: 'google_sync', idToken: 'synthetic' });

  const attacker = { action: 'login', email, password: 'Attacker!Password1' };
  assert.equal((await call({ ...attacker, action: 'register', username: 'Not the owner' })).status, 201);
  const attackerLogin = await call(attacker);
  assert.equal(attackerLogin.status, 200);

  const owner = await google();
  assert.equal(owner.status, 200);
  assert.equal(owner.body.data.id, attackerLogin.body.data.id, 'the existing account is reused');
  assert.equal((await call(attacker)).status, 401, 'the unverified password no longer works');
  assert.equal(await sessionOf(attackerLogin.cookie), null, 'earlier sessions are revoked');
  assert.ok(await sessionOf(owner.cookie), 'the Google session works');

  // A password set after linking (for example through an emailed reset code) stays.
  await db.prepare('UPDATE profiles SET password = ? WHERE email = ?').bind(await hashPassword('Owner!Password2'), email).run();
  assert.equal((await google()).status, 200);
  assert.equal((await call({ action: 'login', email, password: 'Owner!Password2' })).status, 200);

  console.log('Google link takeover: unverified password and sessions are dropped on first link only.');
} finally {
  globalThis.fetch = originalFetch;
  await mf.dispose();
}
