// Stand-ins so the app can be tried without any account. Example.com results are made up.
export const items = { items: [
  { name: 'plaid blazer', query: 'red plaid double breasted blazer', person: '', box: [184, 362, 534, 653] },
  { name: 'wide leg jeans', query: 'blue wide leg jeans with cuffed hem', person: '', box: [505, 384, 859, 718] },
  { name: 'handbag', query: 'navy woven handbag', person: '', box: [544, 331, 701, 421] },
  { name: 'heels', query: 'nude clear strap heels', person: '', box: [871, 631, 978, 778] },
  { name: 'heels', query: 'nude heels', person: '', box: [834, 456, 936, 512] }] };
export const shops = [
  { title: 'Lily Cable Knit Off The Shoulder Sweater', url: 'https://www.vicicollection.com/products/lily-cable-knit-off-the-shoulder-sweater', shop: 'VICI', price: 68, image: '', listed: true },
  { title: 'Most Desired Cable Knit Cardigan', url: 'https://www.vicicollection.com/products/most-desired-cable-knit-cardigan', shop: 'VICI', price: 78, image: '', listed: true },
  { title: 'A link that is dead', url: 'https://www.vicicollection.com/products/this-product-does-not-exist-flux', shop: 'VICI', price: 5, image: '', listed: true },
  { title: 'Black Velvet Blazer', url: 'https://www.vicicollection.com/products/after-hours-velvet-blazer', shop: 'VICI', price: 88, image: '', listed: true },
  { title: 'Another shop that will not answer', url: 'https://store.example.com/item/2', shop: 'Example Two', price: 52, image: '', listed: true },
  { title: 'A post, not a shop', url: 'https://www.instagram.com/p/abc/', shop: 'Instagram', price: null, image: '', listed: null },
  { title: 'A shop that will not answer', url: 'https://shop.example.com/item/1', shop: 'Example', price: 140, image: '', listed: true }];
export function mockEnv(over = {}) {
  const m = new Map();
  const storage = { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v), delete: async (k) => m.delete(k), list: async () => new Map(m), alarm: null, async getAlarm() { return this.alarm; }, async setAlarm(t) { this.alarm = t; } };
  let limits;
  return {
    AI: { run: async (_, { messages }) => {
      const c = messages[0].content;
      const out = Array.isArray(c) ? items : /They answered|Now they say/.test(c)
        ? { query: 'off-white trench coat faux fur collar long', summary: 'A long off-white trench coat with a fake fur collar.', questions: [] }
        : { query: 'off-white trench coat faux fur collar', summary: 'An off-white trench coat with a fake fur collar.', questions: [{ q: 'How long?', choices: ['Short', 'Knee', 'Long'] }, { q: 'Your budget?', choices: ['Under $60', '$60 to $120', 'Over $120'] }] };
      return { choices: [{ message: { content: '```json\n' + JSON.stringify(out) + '\n```' } }] };
    } },
    LIMITS: { idFromName: (x) => x, get: () => ({ fetch: async (u, o) => (limits ??= new over.Limits({ storage })).fetch(new Request(u, o)) }) },
    MOCK_SEARCH: async () => structuredClone(shops), store: m, ...over,
  };
}
