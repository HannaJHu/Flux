import test from 'node:test'; import assert from 'node:assert/strict';
import worker, { Limits, tidyItems, readShopify, checkLink, saleAdvice, pickBest, safeUrl, parseJson } from '../worker/index.js';
import { mockEnv, items } from './mock.js'; import { STORES } from '../public/stores.js'; import { existsSync } from 'node:fs';
const post = (p, b, env, h = {}) => worker.fetch(new Request('https://flux.app/api/' + p, { method: 'POST', body: JSON.stringify(b), headers: h }), env);
const img = 'data:image/png;base64,iVBORw0KGgo=';
const product = { options: [{ name: 'Size' }], variants: [{ id: 1, options: ['S'], available: true, price: 5000, compare_at_price: 10000 }, { id: 2, options: ['M'], available: false, price: 5000, compare_at_price: null }] };
const reply = (status, body, type = 'application/json', url = '') => async () => ({ ok: status < 400, status, url, headers: new Headers({ 'content-type': type }), json: async () => body });

test('Find all joins a pair of shoes and turns boxes the right way', async () => {
  const r = await (await post('find-all', { image: img }, mockEnv({ Limits }))).json();
  assert.equal(r.items.length, 4); assert.deepEqual(r.items[0].box, [0.362, 0.184, 0.653, 0.534]); assert.deepEqual(r.items[3].box, [0.456, 0.834, 0.778, 0.978]);
});
test('Find all keeps shoes on two people apart', () => {
  const s = (person, x) => ({ name: 'boots', person, box: [800, x, 900, x + 60] });
  assert.equal(tidyItems({ items: [s('left person', 100), s('left person', 180), s('right person', 260), s('right person', 340)] }).length, 2);
});
test('Bad AI answers do not break it', () => {
  assert.deepEqual(tidyItems(null), []); assert.deepEqual(tidyItems({ items: [{ name: 'x', box: [1, 2] }, { name: 'y', box: ['a', 1, 2, 3] }] }), []); assert.equal(parseJson('no json here'), null);
});
test('Photos that are not photos are refused', async () => {
  for (const image of ['', 'https://a.com/x.png', 'data:text/html;base64,AAAA']) assert.equal((await post('find-all', { image }, mockEnv({ Limits }))).status, 400);
});
test('Describe asks first, then stops asking', async () => {
  const env = mockEnv({ Limits });
  assert.equal((await (await post('describe', { text: 'white trench' }, env)).json()).questions.length, 2);
  assert.equal((await (await post('describe', { text: 'white trench', answers: [{ q: 'How long?', a: 'Long' }] }, env)).json()).questions.length, 0);
});
test('Stock is checked for the size you picked', () => {
  assert.equal(readShopify(product, 'S').stock, 'sure'); assert.equal(readShopify(product, 'S').was, 100); assert.equal(readShopify(product, 'S').variant, 1);
  assert.equal(readShopify(product, 'M').stock, 'out'); assert.equal(readShopify(product, 'XL').stock, 'check'); assert.equal(readShopify(product, 'XL').variant, null);
});
test('Dead links are dropped and quiet stores are never called in stock', async () => {
  const i = { url: 'https://shop.com/item/1', listed: true, price: 10 };
  assert.equal(await checkLink(i, 'M', reply(404)), null);
  assert.equal(await checkLink(i, 'M', reply(200, '', 'text/html', 'https://shop.com/')), null);
  assert.equal((await checkLink(i, 'M', reply(403))).stock, 'check'); assert.equal((await checkLink(i, 'M', reply(200, '', 'text/html', i.url))).stock, 'maybe');
  assert.equal((await checkLink(i, 'M', async () => { throw new Error(); })).stock, 'check');
});
test('Private and odd links are refused', () => {
  for (const u of ['https://127.0.0.1/a', 'https://localhost/a', 'javascript:alert(1)', 'https://a.internal/', 'https://a.com:8080/', 'nope']) assert.equal(safeUrl(u), null);
  assert.equal(safeUrl('http://shop.com/a').href, 'https://shop.com/a');
});
test('Sale advice only says what we know', () => {
  assert.equal(saleAdvice({ url: 'https://a.com', price: 50, was: 100 }).say, 'buy'); assert.equal(saleAdvice({ url: 'https://a.com', price: 50 }).say, 'unknown');
  assert.equal(saleAdvice({ url: 'https://www.ae.com/x', price: 50 }, new Date('2027-11-01')).say, 'wait'); assert.equal(saleAdvice({ url: 'https://www.ae.com/x', price: 50 }, new Date('2027-03-01')).say, 'unknown');
  assert.equal(saleAdvice({ url: 'https://notae.com/x', price: 50 }, new Date('2027-11-01')).say, 'unknown');
});
test('Best picks skip sold out things', () => {
  const l = [{ url: 'a', price: 1, stock: 'out', shop: 'A' }, { url: 'b', price: 20, stock: 'sure', shop: 'B' }, { url: 'c', price: 10, stock: 'maybe', shop: 'C' }, { url: 'd', price: 90, stock: 'check', shop: 'D' }, { url: 'e', price: 30, stock: 'check', shop: 'E' }];
  assert.deepEqual(pickBest(l), { closest: 'b', cheapest: 'c', priciest: 'd', other: 'e' }); assert.deepEqual(pickBest([]), {});
});
test('The daily limits stop searches', async () => {
  const me = mockEnv({ Limits, MOCK_SEARCH: async () => [], SEARCH_PER_PERSON: '2' }); const s = [];
  for (let i = 0; i < 3; i++) s.push((await post('search', { query: 'coat' }, me)).status); assert.deepEqual(s, [200, 200, 429]);
  const app = mockEnv({ Limits, MOCK_SEARCH: async () => [], SEARCH_PER_DAY: '1' });
  assert.equal((await post('search', { query: 'coat' }, app, { 'cf-connecting-ip': '1.1.1.1' })).status, 200); assert.equal((await post('search', { query: 'coat' }, app, { 'cf-connecting-ip': '2.2.2.2' })).status, 429);
});
test('Search says so when it is not connected, and other sites cannot use it', async () => {
  assert.equal((await post('search', { query: 'coat' }, mockEnv({ Limits, MOCK_SEARCH: null }))).status, 503);
  assert.equal((await post('search', { query: 'coat' }, mockEnv({ Limits }), { origin: 'https://evil.com' })).status, 403);
});
test('A cropped photo is gone after its search', async () => {
  const real = globalThis.fetch; let seen;
  const env = mockEnv({ Limits, MOCK_SEARCH: null, APIFY_TOKEN: 'test' });
  globalThis.fetch = async (u, o) => { seen = JSON.parse(o.body).images[0]; assert.equal((await worker.fetch(new Request(seen), env)).status, 200); return Response.json([{ visual_matches: [] }]); };
  try { assert.equal((await post('search', { image: img }, env)).status, 200); } finally { globalThis.fetch = real; }
  assert.equal((await worker.fetch(new Request(seen), env)).status, 404);
});
test('The store list is big enough and every logo file is there', () => {
  for (const g of ['w', 'm']) assert.ok(STORES.filter((s) => s.g === 'b' || s.g === g).length >= 100);
  assert.equal(new Set(STORES.map((s) => s.n)).size, STORES.length); for (const s of STORES) if (s.l) assert.ok(existsSync(new URL('../public/logos/' + s.l, import.meta.url)));
});
test('Price history keeps each change, and the bag check finds a drop', async () => {
  const env = mockEnv({ Limits }), real = globalThis.fetch, url = 'https://shop.com/products/coat'; let cents = 10000;
  env.LIMITS = (() => { const m = {}; return { idFromName: (n) => n, get: (n) => ({ fetch: (u, o) => { const s = (m[n] ??= new Map()); return new Limits({ storage: { get: async (k) => structuredClone(s.get(k)), put: async (k, v) => void s.set(k, v), setAlarm: async () => {} } }).fetch(new Request(u, o)); } }) }; })();
  globalThis.fetch = reply(200, null); globalThis.fetch = async () => reply(200, { options: [{ name: 'Size' }], variants: [{ id: 7, options: ['M'], available: true, price: cents }] })();
  const look = async (price) => (await (await post('watch', { items: [{ url, price, size: 'M' }] }, env)).json()).items[0];
  try {
    test.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-01') }); assert.deepEqual((await look(100)).history, [['2027-01-01', 100]]);
    test.mock.timers.setTime(+new Date('2027-01-05')); assert.equal((await look(100)).history.length, 1);
    cents = 3000; test.mock.timers.setTime(+new Date('2027-01-09')); const r = await look(100);
    assert.equal(r.price, 30); assert.deepEqual(r.history, [['2027-01-01', 100], ['2027-01-09', 30]]);
  } finally { globalThis.fetch = real; test.mock.timers.reset(); }
});
test('Chat remembers what you asked for before', async () => {
  let seen; const env = mockEnv({ Limits, AI: { run: async (_, { messages }) => { seen = messages[0].content; return { response: '{"query":"long white trench","summary":"A long trench","questions":[{"q":"x","choices":["a","b"]}]}' }; } } });
  const r = await (await post('describe', { text: 'longer', before: 'An off-white trench coat' }, env)).json();
  assert.match(seen, /off-white trench coat/); assert.match(seen, /longer/); assert.equal(r.questions.length, 0);
});
