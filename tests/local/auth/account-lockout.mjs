// A stranger who knows an email address must not be able to lock its owner out.
import assert from 'node:assert/strict';
import { openLocalApi } from '../helpers/local-api.mjs';
import { hashPassword } from '../../../functions/lib/session.js';
import { onRequest as auth } from '../../../functions/api/auth.js';

const { db, call, close } = await openLocalApi();
try {
  await db.prepare('INSERT INTO profiles (id, username, email, password) VALUES (?, ?, ?, ?)')
    .bind('owner', 'Owner', 'owner@example.test', await hashPassword('the right password')).run();
  const send = (ip, body) => call(auth, 'POST', '/api/auth', { ip, body: { email: 'owner@example.test', ...body } });
  const login = (ip, password) => send(ip, { action: 'login', password });

  // IPv6 callers own a whole /64, so changing the last half is still the same stranger.
  const stranger = i => `2001:db8:1:2::${i.toString(16)}`;
  const guesses = [];
  for (let i = 1; i <= 14; i++) guesses.push((await login(stranger(i), `wrong password ${i}`)).status);
  assert.deepEqual(guesses, [...Array(10).fill(401), ...Array(4).fill(429)], 'guessing is still limited');
  assert.equal((await login('192.0.2.50', 'the right password')).status, 200, 'the owner can still log in');

  // Guessing from many places is still bounded for one account.
  let allowed = 0;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 10; j++) if ((await login(`198.51.100.${i}`, 'x')).status === 401) allowed++;
  assert.ok(allowed <= 100 && allowed > 60, `${allowed} guesses allowed`);

  for (let i = 0; i < 4; i++) await send('203.0.113.1', { action: 'forgot_password' });
  assert.equal((await send('203.0.113.1', { action: 'forgot_password' })).status, 429);
  assert.equal((await send('192.0.2.50', { action: 'forgot_password' })).status, 200, 'the owner can still ask for a reset code');

  for (let i = 0; i < 6; i++) await send('203.0.113.1', { action: 'verify_reset_code', code: '000000' });
  assert.equal((await send('203.0.113.1', { action: 'verify_reset_code', code: '000000' })).status, 429);
  assert.equal((await send('192.0.2.50', { action: 'verify_reset_code', code: '000000' })).status, 400, 'the owner can still enter a code');
  // Six digits can be guessed, so the total across addresses stays small.
  let codes = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if ((await send(`203.0.113.${10 + i}`, { action: 'verify_reset_code', code: '000000' })).status === 400) codes++;
  assert.ok(codes <= 10, `${codes} more reset codes tried`);
  console.log(JSON.stringify({ guesses: allowed, codes }));
} finally { await close(); }
