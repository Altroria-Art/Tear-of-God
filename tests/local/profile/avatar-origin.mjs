// A profile picture hosted elsewhere would report every viewer's address to its owner.
import assert from 'node:assert/strict';
import { openLocalApi } from '../helpers/local-api.mjs';
import { onRequest as auth } from '../../../functions/api/auth.js';

const { db, env, call, close } = await openLocalApi();
const realFetch = globalThis.fetch;
try {
  env.R2_PUBLIC_URL = 'https://images.test';
  const google = 'https://lh3.googleusercontent.com/a/photo';
  await db.prepare("INSERT INTO profiles (id, username, email, avatar_url) VALUES ('u', 'U', 'u@example.test', ?)").bind(google).run();
  const save = avatar_url => call(auth, 'POST', '/api/auth', { as: 'u', body: { action: 'update_profile', username: 'New name', avatar_url } });
  for (const url of ['https://tracker.test/p.gif', 'https://images.test.evil.test/profiles/a.png', 'https://images.test/profiles/../a.png', 'https://images.test/profiles/a.png?x=1']) {
    assert.equal((await save(url)).status, 400, url);
  }
  assert.equal((await save(google)).status, 200, 'saving the profile with an unchanged picture works');
  const uploaded = 'https://images.test/profiles/3f2a.webp';
  assert.equal((await save(uploaded)).body.data.avatar_url, uploaded);
  assert.equal((await save('')).status, 200, 'the picture can be removed');

  // photoUrl can be edited by the account holder through Firebase, so it is not trusted either.
  const signIn = async (localId, photoUrl) => {
    globalThis.fetch = async () => Response.json({ users: [{ localId, email: `${localId}@example.test`, emailVerified: true, photoUrl, providerUserInfo: [{ providerId: 'google.com' }] }] });
    return (await call(auth, 'POST', '/api/auth', { body: { action: 'google_sync', idToken: 'token' } })).body.data.avatar_url;
  };
  assert.equal(await signIn('g1', google), google);
  assert.equal(await signIn('g2', 'https://tracker.test/p.gif'), null);
} finally { globalThis.fetch = realFetch; await close(); }
