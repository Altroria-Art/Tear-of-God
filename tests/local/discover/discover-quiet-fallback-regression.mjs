// หน้า Discover: สถานะโหลด/ผิดพลาด/ว่าง การสลับการเรียงและผู้ใช้ ต้องไม่โชว์ข้อมูลเก่าหรือของคนอื่น
import assert from 'node:assert/strict';
import { mountPage, elements, text } from '../helpers/component-harness.mjs';

const cards = tree => elements(tree).filter(node => node.type === 'test-TemplateExpandedCard').map(node => node.props.template);
const alerts = tree => elements(tree).filter(node => node.props.role === 'alert');
const skeletons = tree => elements(tree).filter(node => node.type?.name === 'TemplateCardSkeleton');

for (const sort of ['popular', 'recent']) {
  const requests = [];
  const page = await mountPage('src/pages/Discover.jsx', {
    fetchHashtags: async () => ({ data: [] }),
    fetchTemplates: options => new Promise(resolve => requests.push({ options, resolve })),
    fetchDiscoverBoards: async () => ({ data: [], error: 'boards unavailable' }),
  }, { params: new URLSearchParams('sort=' + sort) });
  try {
    const { signal, ...options } = requests[0].options;
    assert(signal instanceof AbortSignal);
    assert.deepEqual(options, { page: 1, limit: 3, sort, q: undefined, saved: undefined });
    assert.equal(skeletons(page.state.tree).length, 3, 'Loading until the catalog responds');
    requests[0].resolve({ data: [{ id: 'topic' }], total: 1 });
    await page.flush();
    assert.deepEqual(cards(page.state.tree).map(topic => topic.id), ['topic'], 'A board outage must not hide topics');

    page.state.router.params = new URLSearchParams('sort=views');
    page.render();
    const late = requests[1];
    page.state.router.params = new URLSearchParams('sort=' + sort);
    page.render();
    assert(late.options.signal.aborted, 'Switching sort aborts the old catalog request');
    late.resolve({ data: [{ id: 'stale' }], total: 1 });
    await page.flush();
    assert(!cards(page.state.tree).some(topic => topic.id === 'stale'), 'Ignore a response from the previous sort');

    requests[2].resolve({ error: 'temporary failure', data: [{ id: 'bad-data' }] });
    await page.flush();
    assert(alerts(page.state.tree).some(node => text(node).includes('temporary failure')));
    assert.equal(cards(page.state.tree).length, 0);
    elements(page.state.tree).find(node => node.type === 'button' && text(node) === 'common.retry').props.onClick();
    page.render();
    requests[3].resolve({ data: [], total: 0 });
    await page.flush();
    assert(text(page.state.tree).includes('discover.noResults'), 'Empty success clears the old error');
    assert.equal(alerts(page.state.tree).length, 0);
  } finally { await page.dispose(); }
}

const requests = [];
const saved = await mountPage('src/pages/Discover.jsx', {
  fetchHashtags: async () => ({ data: [] }),
  fetchTemplates: options => new Promise(resolve => requests.push({ options, resolve })),
  fetchDiscoverBoards: async () => ({ data: [] }),
}, { params: new URLSearchParams('view=saved') });
try {
  await saved.flush();
  assert.equal(requests.length, 0, 'Signed-out visitors do not request saved topics');
  assert(text(saved.state.tree).includes('discover.savedLogin'));

  saved.state.user = { id: 'one' }; saved.render();
  requests[0].resolve({ data: [{ id: 'one-topic' }], total: 1 }); await saved.flush();
  assert.deepEqual(cards(saved.state.tree).map(topic => topic.id), ['one-topic']);

  saved.state.user = { id: 'two' }; saved.render(); await saved.flush();
  assert.equal(cards(saved.state.tree).length, 0, "Previous viewer's saved cards disappear while loading");
  requests[1].resolve({ data: [{ id: 'two-topic' }], total: 1 }); await saved.flush();
  assert.deepEqual(cards(saved.state.tree).map(topic => topic.id), ['two-topic']);
} finally { await saved.dispose(); }

console.log('Discover: loading, stale sort responses, error retry, empty state, board outage and saved-view identity passed.');
