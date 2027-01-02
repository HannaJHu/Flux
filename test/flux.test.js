import test from 'node:test'; import assert from 'node:assert/strict';
import worker, { Limits, tidyItems, readShopify, checkLink, saleAdvice, pickBest, safeUrl, parseJson, judge, shopsToAsk, fromStores, fromAmazon, withDetail, fireStores, fireTikTok } from '../worker/index.js';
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
  assert.deepEqual(tidyItems(null), []); assert.deepEqual(tidyItems({ items: [{ name: 'x', box: [1, 2] }, { name: 'y', box: ['a', 1, 2, 3] }] }).map((i) => [i.name, i.box]), [['x', null], ['y', null]]); assert.equal(parseJson('no json here'), null);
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
  const me = mockEnv({ Limits, MOCK_SEARCH: async () => [], SHOPS_PER_PERSON: '2' }); const s = [];
  for (let i = 0; i < 3; i++) s.push((await post('search', { query: 'coat' }, me)).status); assert.deepEqual(s, [200, 200, 429]);
  const app = mockEnv({ Limits, MOCK_SEARCH: async () => [], SHOPS_PER_DAY: '1' });
  assert.equal((await post('search', { query: 'coat' }, app, { 'cf-connecting-ip': '1.1.1.1' })).status, 200); assert.equal((await post('search', { query: 'coat' }, app, { 'cf-connecting-ip': '2.2.2.2' })).status, 429);
});
test('The wider search says so when it is not connected, and other sites cannot use it', async () => {
  assert.equal((await post('search', { query: 'coat', deep: true }, mockEnv({ Limits, MOCK_SEARCH: null }))).status, 503);
  assert.equal((await post('search', { query: 'coat' }, mockEnv({ Limits }), { origin: 'https://evil.com' })).status, 403);
});
test('A cropped photo is gone after its search', async () => {
  const real = globalThis.fetch; let seen;
  const env = mockEnv({ Limits, MOCK_SEARCH: null, APIFY_TOKEN: 'test' });
  globalThis.fetch = async (u, o) => { if (!String(u).includes('google-lens')) return Response.json([]); seen = JSON.parse(o.body).images[0]; assert.equal((await worker.fetch(new Request(seen), env)).status, 200); return Response.json([{ visual_matches: [] }]); };
  try { assert.equal((await post('search', { image: img }, env)).status, 200); } finally { globalThis.fetch = real; }
  assert.equal((await worker.fetch(new Request(seen), env)).status, 404);
});
test('The store list is big enough and every logo file is there', () => {
  for (const g of ['w', 'm']) assert.ok(STORES.filter((s) => s.g === 'b' || s.g === g).length >= 100);
  assert.equal(new Set(STORES.map((s) => s.n)).size, STORES.length); for (const s of STORES) if (s.l) assert.ok(existsSync(new URL('../public/logos/' + s.l, import.meta.url)));
});
test('The bag check finds a price drop, even a big one', async () => {
  const real = globalThis.fetch; globalThis.fetch = reply(200, { options: [{ name: 'Size' }], variants: [{ id: 7, options: ['M'], available: true, price: 3000 }] });
  try {
    const { items: [r] } = await (await post('watch', { items: [{ url: 'https://shop.com/products/coat', price: 100, size: 'M' }] }, mockEnv({ Limits }))).json();
    assert.equal(r.price, 30); assert.equal(r.live, true); assert.equal(r.stock, 'sure');
  } finally { globalThis.fetch = real; }
});
test('Shopify search sends the photo with the words, and keeps the link as given', async () => {
  const real = globalThis.fetch; let sent; const url = 'https://shop.com/products/coat?variant=1&_gsid=abc&utm_source=shopify';
  const p = (currency) => ({ title: 'Coat', variants: [{ url, price: { amount: 5399, currency }, list_price: { amount: 8999, currency }, availability: { available: true }, seller: { name: 'Shop' }, media: [{ url: 'https://cdn.shopify.com/a.jpg' }] }] });
  globalThis.fetch = async (u, o) => { if (!String(u).includes('catalog.shopify.com')) return reply(403)(); sent = JSON.parse(o.body).params.arguments; return Response.json({ result: { structuredContent: { products: [p('USD'), p('GBP')] } } }); };
  try {
    const d = await (await post('search', { query: 'ivory coat', image: img, max: 60 }, mockEnv({ Limits, MOCK_SEARCH: null }))).json();
    assert.equal(d.results.length, 1); assert.equal(d.results[0].url, url); assert.equal(d.results[0].price, 53.99); assert.equal(d.results[0].stock, 'maybe'); assert.equal(d.results[0].sale.say, 'buy');
    assert.equal(sent.catalog.like[0].image.data, 'iVBORw0KGgo='); assert.equal(sent.catalog.filters.price.max, 6000); assert.match(sent.catalog.query, /women's ivory coat/); assert.equal(sent.meta['ucp-agent'].profile, 'https://flux.app/ucp-profile.json');
  } finally { globalThis.fetch = real; }
});
test('Chat remembers what you asked for before', async () => {
  let seen; const env = mockEnv({ Limits, AI: { run: async (_, { messages }) => { seen = messages[0].content; return { response: '{"query":"long white trench","summary":"A long trench","questions":[{"q":"x","choices":["a","b"]}]}' }; } } });
  const r = await (await post('describe', { text: 'longer', before: 'An off-white trench coat' }, env)).json();
  assert.match(seen, /off-white trench coat/); assert.match(seen, /longer/); assert.equal(r.questions.length, 0);
});
test('A brand the AI can read goes into the search words', () => {
  const q = (r) => tidyItems({ items: [{ name: 'white sneakers', box: [0, 0, 500, 500], ...r }] })[0].query;
  assert.equal(q({ brand: 'Hoka', query: 'white running sneakers' }), 'Hoka white running sneakers');
  assert.equal(q({ brand: 'Hoka', query: 'white HOKA sneakers' }), 'white HOKA sneakers');
  assert.equal(q({ brand: 'unknown', query: 'white sneakers' }), 'white sneakers');
});
test('TikTok Shop and Shein results keep their links and are never called in stock for sure', async () => {
  const real = globalThis.fetch, tt = 'https://shop.tiktok.com/us/pdp/halter/17', sh = 'https://us.shein.com/Halter-p-1.html';
  globalThis.fetch = async (u) => (String(u).includes('tiktok') ? Response.json([{ name: 'Halter', price: '$1,026.56', originalPrice: 1100, productUrl: tt }]) : String(u).includes('shein') ? Response.json([{ name: 'Top', url: sh, inStock: true, price: { usdCurrent: 9, original: 12, currency: 'USD' } }]) : reply(500)());
  try {
    const { results: r } = await (await post('search', { query: 'halter' }, mockEnv({ Limits, MOCK_SEARCH: null, APIFY_TOKEN: 'x' }))).json();
    assert.deepEqual(r.map((i) => [i.url, i.price, i.was, i.stock]), [[tt, 1026.56, 1100, 'check'], [sh, 9, 12, 'check']]);
  } finally { globalThis.fetch = real; }
});
test('A close look makes the search words exact, and a failed look keeps the first words', async () => {
  const go = async (content) => (await (await post('search', { query: 'white shoes', image: img, look: true }, mockEnv({ Limits, AI: { run: async () => ({ response: content }) } }))).json()).query;
  assert.equal(await go('{"letters":"HOKA","brand":"Hoka","query":"white running shoes thick sole","short":"white running shoes"}'), 'Hoka white running shoes thick sole');
  assert.equal(await go('{"letters":"","brand":"Axel Arigato","query":"white chunky shoes","short":"white shoes"}'), 'white chunky shoes');
  assert.equal(await go('sorry'), 'white shoes');
});
test('Visitor codes from other days are cleared, and today stays', async () => {
  const env = mockEnv({ Limits }), day = new Date().toISOString().slice(0, 10);
  let set; const s = { get: async (k) => env.store.get(k), put: async (k, v) => void env.store.set(k, v), delete: async (k) => env.store.delete(k), list: async () => new Map(env.store), getAlarm: async () => null, setAlarm: async (t) => { set = t; } };
  const l = new Limits({ storage: s }); env.store.set('ai:2020-01-01:abc', 3);
  await l.fetch(new Request('https://limits/', { method: 'POST', body: JSON.stringify({ op: 'take', keys: [{ name: `ai:${day}:abc`, cost: 1, max: 5, kind: 'me' }] }) }));
  assert.ok(set > Date.now()); await l.alarm(); assert.deepEqual([...env.store.keys()], [`ai:${day}:abc`]);
});

test('Look-alikes come first, and wrong things and cheap wrong things do not win', async () => {
  const env = mockEnv({ Limits, AI: { run: async () => ({ response: '{"scores":{"1":1,"2":9,"3":5}}' }) } }), l = [{ url: 'a', price: 5, shop: 'A' }, { url: 'b', price: 40, shop: 'B' }, { url: 'c', price: 9, shop: 'C' }].map((i) => ({ ...i, image: 'x', stock: 'check' }));
  const out = await judge(env, new Request('https://flux.app/'), 'top', img, l, async () => img);
  assert.deepEqual(out.map((i) => i.url), ['b', 'c']); assert.deepEqual(pickBest(out), { closest: 'b', cheapest: 'b', priciest: undefined, other: 'c' });
  const bad = mockEnv({ Limits, AI: { run: async () => ({ response: '{"scores":"no"}' }) } });
  assert.equal((await judge(bad, new Request('https://flux.app/'), 'top', img, l, async () => img)).length, 3);
});
test('Favorite shops are asked only for what they sell', () => {
  const n = (what) => shopsToAsk(['Shein', 'American Eagle', 'Hoka', 'Aerie'].map((x) => STORES.find((s) => s.n === x)).concat(null, 'x'), what).map((s) => s.n);
  assert.deepEqual(n('white running sneakers'), ['Hoka']); assert.deepEqual(n('black leggings'), ['Aerie', 'American Eagle']); assert.deepEqual(n('white jeans'), ['American Eagle', 'Aerie']);
  const shops = shopsToAsk([{ n: 'Aerie', d: 'aerie.com' }], 'leggings'), row = { title: 'OG Legging', priceNumeric: 13.98, originalPriceNumeric: 35, currency: 'USD', productUrl: '', imageUrl: 'https://a.com/a.webp', condition: 'new' };
  const got = fromStores([{ ...row, merchant: 'Aerie' }, { ...row, merchant: 'ThredUp' }, { ...row, merchant: 'Aerie', condition: 'used' }], shops);
  assert.equal(got.length, 1); assert.equal(got[0].was, 35); assert.match(got[0].url, /^https:\/\/www\.google\.com\/search\?udm=28&q=Aerie/);
  assert.equal(fromAmazon([{ title: 'x', url: 'https://www.amazon.com/dp/1', price: 5, currency: 'GBP' }]).length, 0);
});
test('When the paid searches run out, the free search still answers', async () => {
  const real = globalThis.fetch, asked = []; globalThis.fetch = async (u) => { asked.push(String(u)); return Response.json({ result: { structuredContent: { products: [] } } }); };
  try { const d = await (await post('search', { query: 'coat' }, mockEnv({ Limits, MOCK_SEARCH: null, APIFY_TOKEN: 'x', SEARCH_PER_MONTH: '0' }))).json(); assert.equal(d.wide, false); assert.ok(asked.length && asked.every((u) => u.includes('shopify'))); } finally { globalThis.fetch = real; }
});
test('Connecting needs the secret link, works once, refreshes itself and is not cleaned up', async () => {
  const env = mockEnv({ Limits, MOCK_SEARCH: null, CONNECT_KEY: 'right' }), get = (p) => worker.fetch(new Request('https://flux.app/api/' + p), env), real = globalThis.fetch; let grant;
  const deep = async () => (await (await get('status')).json()).deep;
  assert.equal((await get('connect?key=wrong')).status, 404); assert.equal((await get('connect')).status, 404);
  globalThis.fetch = async (u, o) => { u = String(u); if (u.endsWith('/token')) { grant = new URLSearchParams(o.body); return Response.json({ access_token: grant.get('grant_type') === 'refresh_token' ? 'new' : 'old', refresh_token: 'r', expires_in: 3600 }); } return Response.json(u.endsWith('/apps') ? { client_id: 'c' } : {}); };
  try {
    const go = await get('connect?key=right'), to = new URL(go.headers.get('location')); assert.equal(go.status, 302); assert.equal(to.host, 'console.apify.com');
    assert.equal((await get('connected?code=1&state=nope')).status, 400); assert.equal(await deep(), false);
    const state = to.searchParams.get('state'), done = await get('connected?code=1&state=' + state); assert.equal(done.status, 200); assert.ok(!/old|"r"/.test(await done.text()));
    assert.equal((await get('connected?code=1&state=' + state)).status, 400); assert.equal(await deep(), true); assert.equal((await get('connect?key=right')).status, 200);
    env.store.get('login:apify').until = Date.now(); assert.equal(await deep(), true); assert.equal(grant.get('grant_type'), 'refresh_token'); assert.equal(env.store.get('login:apify').access, 'new');
    await new Limits({ storage: { get: async (k) => env.store.get(k), delete: async (k) => env.store.delete(k), list: async () => new Map(env.store) } }).alarm(); assert.ok(env.store.has('login:apify'));
  } finally { globalThis.fetch = real; }
});
test('Firecrawl answers first for favorite stores, and Apify steps in when it cannot', async () => {
  const real = globalThis.fetch, asked = []; let status = 200; const offer = (domain, price, x = {}) => ({ url: 'https://buy.trychannel3.com/' + price, domain, price: { price, currency: 'USD', compare_at_price: null }, availability: 'InStock', ...x });
  globalThis.fetch = async (u, o) => { u = String(u); asked.push([u, o?.body && JSON.parse(o.body)]); return u.includes('api.firecrawl.dev') ? Response.json({ data: { alexandria: [{ data: { products: [{ title: 'OG Legging', brands: [{ name: 'Aerie' }], images: [{ url: 'https://cdn.trychannel3.com/a' }], offers: [offer('ae.com', 34.95)] }] } }] } }, { status }) : Response.json([]); };
  const ask = async (env) => { asked.length = 0; return (await post('search', { query: 'black leggings', name: 'leggings', pass: 'stores', image: img, shops: [{ n: 'Aerie', d: 'aerie.com' }], size: 'M', gender: 'women' }, env)).json(); };
  const calls = (w) => asked.filter(([u]) => u.includes(w)).length, env = (x) => mockEnv({ Limits, MOCK_SEARCH: null, FIRECRAWL_TOKEN: 'f', APIFY_TOKEN: 'a', ...x });
  try {
    const d = await ask(env()), q = asked.find(([u]) => u.includes('firecrawl'))[1].alexandria.options; assert.equal(d.results[0].shop, 'Aerie'); assert.equal(q.website_ids, 'ae.com'); assert.equal(q.base64_image, img.split(',')[1]); assert.equal(calls('apify'), 0);
    await ask(env({ FIRE_PER_MONTH: '6' })); assert.equal(calls('firecrawl'), 0); assert.equal(calls('apify'), 1);
    status = 402; await ask(env()); assert.equal(calls('firecrawl'), 1); assert.equal(calls('apify'), 1);
  } finally { globalThis.fetch = real; }
  const b = { n: 'Brandy Melville', d: 'us.brandymelville.com' }; assert.deepEqual(fireStores([{ title: 'x', offers: [offer('eu.brandymelville.com', 5)] }, { title: 'y', offers: [offer('other.com', 5)] }, { title: 'z', offers: [offer('us.brandymelville.com', 5, { condition: 'used' })] }], [b]).map((i) => i.shop), ['Brandy Melville']);
  assert.equal(fireTikTok([{ title: 't', seo_url: { canonical_url: 'https://www.tiktok.com/shop/pdp/1' }, product_price_info: { currency_name: 'USD', sale_price_decimal: '24.99' } }])[0].price, 24.99);
});
test('Firecrawl connects with its own Allow page', async () => {
  const env = mockEnv({ Limits, MOCK_SEARCH: null, CONNECT_KEY: 'right' }), get = (p) => worker.fetch(new Request('https://flux.app/api/' + p), env), real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { u = String(u); if (u.endsWith('/token')) { assert.ok(u.startsWith('https://www.firecrawl.dev/')); return Response.json({ access_token: 'fco', refresh_token: 'fcr', expires_in: 3600 }); } return Response.json({ client_id: 'c' }); };
  try {
    const to = new URL((await get('connect?key=right&to=firecrawl')).headers.get('location')); assert.equal(to.host, 'www.firecrawl.dev'); assert.equal(to.searchParams.get('resource'), 'https://api.firecrawl.dev/');
    assert.equal((await get('connected?code=1&state=' + to.searchParams.get('state'))).status, 200); assert.ok(env.store.has('login:firecrawl')); assert.ok(!env.store.has('login:apify'));
  } finally { globalThis.fetch = real; }
});
test('The detail that sets a piece apart stays in the short name', () => {
  assert.equal(withDetail('Blue print halter', 'light blue halter with beaded fringe'), 'beaded Blue print halter');
  assert.equal(withDetail('Cream sherpa pullover', 'cream sherpa half zip'), 'Cream sherpa pullover'); assert.equal(withDetail('', 'beaded'), '');
});

test('Pants are never lost or taken for shoes', () => {
  const near = (n, top) => ({ name: n, person: 'friend', box: [top, 300, top + 200, 500] });
  assert.equal(tidyItems({ items: [near('black sneakers', 700), near('flat front pants', 560), near('bootcut jeans', 420)] }).length, 3);
  assert.deepEqual(shopsToAsk([{ n: 'Nike', d: 'nike.com' }, { n: 'Edikted', d: 'edikted.com' }], 'bootcut jeans').map((s) => s.n), ['Edikted']);
});
test('An unknown size never gets a cart code, and jeans sizes are only a maybe', () => {
  const jeans = { title: 'Wide Leg Jeans', options: [{ name: 'Size' }], variants: [{ id: 1, options: ['24'], available: true, price: 5000 }, { id: 2, options: ['28'], available: true, price: 5000 }] };
  assert.equal(readShopify(product, '').variant, null); assert.equal(readShopify(jeans, 'M').stock, 'maybe'); assert.match(readShopify(jeans, 'M').note, /28/); assert.equal(readShopify(jeans, 'M').variant, null); assert.equal(readShopify(jeans, 'XL').stock, 'check');
});
