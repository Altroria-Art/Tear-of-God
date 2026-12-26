// A whole class on one campus Wi-Fi shares one address and must be able to sign up together.
import assert from 'node:assert/strict';
import { openLocalApi } from '../helpers/local-api.mjs';
import { onRequest as auth } from '../../../functions/api/auth.js';

const { call, close } = await openLocalApi();
try {
  const register = i => call(auth, 'POST', '/api/auth', {
    ip: '203.0.113.9',
    body: { action: 'register', username: `Student ${i}`, email: `student${i}@example.test`, password: 'student-pass' },
  });
  const statuses = [];
  for (let i = 0; i < 45; i++) statuses.push((await register(i)).status);
  assert.deepEqual(statuses, Array(45).fill(201), 'a class of 45 can sign up from one address');

  let created = statuses.length;
  for (let i = 45; i < 125; i++) if ((await register(i)).status === 201) created++;
  assert.ok(created <= 100, `${created} accounts from one address in an hour`);
  console.log('shared-wifi-signup: ok');
} finally {
  await close();
}
