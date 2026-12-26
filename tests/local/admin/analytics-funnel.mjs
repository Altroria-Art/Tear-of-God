// Real client tracker -> real /api/analytics -> real admin funnel, on local D1.
import { SQL_SCRIPT_SEPARATOR } from '../helpers/sql.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

import { onRequestPost as recordEvents } from '../../../functions/api/analytics.js';
import { onRequest as admin } from '../../../functions/api/admin/index.js';

const stubs = {
  react: 'export const useEffect = fn => fn();',
  'react-router-dom': 'export const useLocation = () => globalThis.__location;',
  i18n: 'export default { t: key => key };',
};
const bundle = await build({
  stdin: {
    contents: `export { default as Tracker } from './src/components/analytics/AnalyticsTracker.jsx';
      export { createRanking } from './src/lib/api.js';
      export { trackShare } from './src/lib/analytics.js';`,
    resolveDir: '.', loader: 'js',
  },
  bundle: true, format: 'esm', platform: 'node', jsx: 'automatic', write: false,
  plugins: [{ name: 'stubs', setup(ctx) {
    ctx.onResolve({ filter: /^(react|react-router-dom|(\.\.\/)+i18n)$/ }, args => ({ path: args.path.replace(/^(\.\.\/)+/, ''), namespace: 'stub' }));
    ctx.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: stubs[args.path], loader: 'js' }));
  } }],
});
const directory = new URL('../../../.wrangler/component-tests/', import.meta.url);
await mkdir(directory, { recursive: true });
const output = new URL(`analytics-funnel-${crypto.randomUUID()}.mjs`, directory);
await writeFile(output, bundle.outputFiles[0].text);

const mf = new Miniflare(convertV4MiniflareOptions({
  modules: true,
  script: 'export default { fetch() { return new Response("local test"); } }',
  compatibilityDate: '2026-01-01',
  d1Databases: ['DB'],
}));

try {
  const db = await mf.getD1Database('DB');
  const schema = (await readFile(new URL('../../../schema.sql', import.meta.url), 'utf8'))
    .split(/\r?\n/).filter(line => !line.trimStart().startsWith('--')).join('\n')
    .split(SQL_SCRIPT_SEPARATOR).map(statement => statement.trim()).filter(Boolean);
  await db.batch(schema.map(statement => db.prepare(statement)));
  await db.prepare("INSERT INTO profiles (id, username, email, role) VALUES ('admin', 'Admin', 'admin@example.test', 'admin')").run();
  const env = { tear_of_god_db: db };

  const sent = [];
  let published = 0;
  globalThis.fetch = (url, options) => {
    if (url === '/api/rankings') return Promise.resolve(Response.json({ success: true, data: { id: `ranking-${++published}` } }));
    const response = recordEvents({
      request: new Request(`http://local${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: options.body }),
      env, data: {}, waitUntil() {},
    });
    sent.push(response);
    return response;
  };
  const settle = async () => {
    await new Promise(resolve => setImmediate(resolve));
    for (const response of await Promise.all(sent)) assert.equal(response.status, 202);
  };

  // One fresh module instance and storage per visitor, like a separate browser tab.
  async function visitor(name, steps) {
    const storage = new Map();
    globalThis.sessionStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
    globalThis.window = Object.assign(new EventTarget(), { location: { origin: 'http://local' } });
    const app = await import(`${output.href}?visitor=${name}`);
    const actions = {
      open(path) {
        const [pathname, search = ''] = path.split('?');
        globalThis.__location = { pathname, search: search && `?${search}` };
        app.Tracker();
      },
      async publish() { assert.equal((await app.createRanking({})).error, null); },
      share() { app.trackShare('/post/p1'); },
    };
    for (const [action, argument] of steps) {
      await actions[action](argument);
      await settle();
    }
  }

  await visitor('feed-button', [['open', '/'], ['open', '/rank?template=t1'], ['publish'], ['share']]);
  await visitor('friend-post-link', [['open', '/post/p1'], ['open', '/rank?template=t1'], ['publish']]);
  await visitor('create-page', [['open', '/create'], ['publish']]);
  await visitor('topic-page', [['open', '/'], ['open', '/template/t1'], ['open', '/rank?template=t1'], ['publish']]);
  await visitor('community-link-only', [['open', '/template/t1/community']]);

  const result = await (await admin({
    request: new Request('http://local/api/admin?action=analytics&days=7'),
    env, data: { user: { id: 'admin' } },
  })).json();

  assert.deepEqual(
    result.data.funnel.map(stage => [stage.key, stage.sessions]),
    [['visit', 5], ['start', 4], ['publish', 4], ['share', 1]],
  );
  console.log('Analytics funnel: every entry route and both publish paths are counted.');
} finally {
  await mf.dispose();
  await rm(output, { force: true });
}
