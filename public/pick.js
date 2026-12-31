// Shared by the server and the app. "like" is how close the AI says the photos are, from 0 to 10.
export function pickBest(list) {
  const live = list.filter((i) => i.stock !== 'out'), closest = live.find((i) => i.price) ?? live[0]; if (!closest) return {};
  // A cheap thing that looks nothing like it is not a good deal, so compare prices only among the look-alikes.
  const near = live.filter((i) => i.price > 0 && (i.like == null || closest.like == null || i.like >= Math.min(6, closest.like))), by = [...near].sort((a, b) => a.price - b.price);
  const cheapest = by[0], priciest = by.length > 1 ? by.at(-1) : undefined, used = new Set([closest, cheapest, priciest]);
  return { closest: closest.url, cheapest: cheapest?.url, priciest: priciest?.url, other: live.find((i) => !used.has(i) && i.shop !== closest.shop)?.url };
}
// A favorite shop gets a small push, but only for things that already look right.
const rank = (i) => (i.like ?? 5) + (i.fav && i.like >= 6 ? 1.5 : 0);
export const byLook = (l) => [...l].sort((a, b) => rank(b) - rank(a) || !!a.used - !!b.used || !!b.price - !!a.price);
