import { STORES } from './stores.js';
import { pickBest, byLook } from './pick.js';
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (n) => (n == null ? 'Price on store page' : '$' + (Number.isInteger(+n) ? n : (+n).toFixed(2)));
const link = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : '#'; } catch { return '#'; } };
const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  pic: icon('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.6"/><path d="M4.5 17l4.5-4 3 2.5 3.5-3.5 4 4"/>'), cam: icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>'), pen: icon('<path d="M4 20l1-5L16 4l4 4L9 19z"/>'),
  back: icon('<path d="M15 5l-7 7 7 7"/>'), home: icon('<path d="M4 11l8-7 8 7v9H4z"/>'), bag: icon('<path d="M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0"/>'),
  me: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'), tick: icon('<path d="M5 12l5 5 9-10"/>'),
};
const SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3X'];

// Everything personal stays in this browser.
const KEY = 'flux1';
let me = { gender: '', size: '', shops: [], bag: [], seen: {}, address: {} };
try { me = { ...me, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* first visit */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { toast('This browser is not saving your choices.'); } };
let look = null;      // { image, items, picked }
let deepOn = false;   // is the wider Google search connected
let run = null;       // { tabs: [{ name, query, thumb, state, data }], at }
const freshChat = () => ({ turns: [], before: '', text: '', busy: '' });
let chat = freshChat();

let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }
async function api(path, body) {
  let r;
  try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); }
  catch { throw new Error('You seem to be offline. Check your internet and try again.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || 'Something went wrong. Please try again.');
  return d;
}

// Pop-ups. Only for real price drops and real sales.
function pop(title, body, button) {
  if ($('dialog')) return; const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><button class="x" aria-label="Close">${icon('<path d="M6 6l12 12M18 6L6 18"/>')}</button></form><h2 class="big">${title}</h2>${body}${button}`;
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('a')) d.close(); });
  document.body.append(d); d.showModal();
}
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dayName = (s) => new Date(s + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
function past(i) {
  const h = i.history || []; if (!h.length) return i.live === false ? '<p class="note">This store does not let us watch its price.</p>' : '';
  const low = Math.min(...h.map((x) => x[1])), hi = Math.max(...h.map((x) => x[1]));
  return `<details><summary>Price history</summary>${h.length < 2 ? `<p class="note">${money(h[0][1])} since ${dayName(h[0][0])}, the day you saved it.</p>` : `<p class="note">Lowest ${money(low)}, highest ${money(hi)}</p><ul class="hist">${h.slice(-8).reverse().map(([d, p]) => `<li><span>${dayName(d)}</span><i style="width:${Math.round((p / hi) * 100)}%"></i><b>${money(p)}</b></li>`).join('')}</ul>`}</details>`;
}
async function watchBag() {
  if (!me.bag.length || Date.now() - (me.watched || 0) < 36e5) return;
  let r; try { r = (await api('watch', { items: me.bag.map(({ url, price, size }) => ({ url, price, size })) })).items; } catch { return; }
  me.watched = Date.now(); const drops = [];
  for (const n of r) {
    const i = me.bag.find((x) => x.url === n.url); if (!i) continue;
    if (n.gone) { i.gone = true; continue; }
    if (n.live && n.price < i.price) drops.push({ ...i, now: n.price });
    if (n.live) { if (n.price !== i.history?.at(-1)?.[1]) i.history = [...(i.history || []).filter((h) => h[0] !== today()), [today(), n.price]].slice(-60); i.price = n.price; } i.live = n.live; i.stock = n.stock; if (n.variant) i.variant = n.variant;
  }
  save(); if (['bag', 'home'].includes(location.hash.slice(1) || 'home')) draw();
  if (drops.length) { $('dialog')?.close(); setTimeout(() => pop(drops.length > 1 ? `${drops.length} prices dropped` : 'The price dropped', drops.slice(0, 4).map((i) => `<div class="row"><img src="${link(i.image)}" alt=""><div><b>${esc(i.title)}</b>Now ${money(i.now)} <s>${money(i.price)}</s></div></div>`).join(''), '<a class="btn pri" href="#bag">See my bag</a>')); }
}
function dealPop() {
  const day = new Date().toDateString(); if (me.dealDay === day || $('dialog')) return;
  const s = (feedItems || []).filter((i) => i.was > i.price).sort((a, b) => a.price / a.was - b.price / b.was); if (s.length < 3) return;
  me.dealDay = day; save();
  pop(`Up to ${Math.floor((1 - s[0].price / s[0].was) * 100)}% off at ${esc(s[0].shop)}`, `<div class="deal">${s.slice(0, 3).map((i) => `<a href="${link(i.url)}" target="_blank" rel="noopener noreferrer"><img src="${link(i.image)}" alt="${esc(i.title)}">${money(i.price)} <s>${money(i.was)}</s></a>`).join('')}</div><p class="mu">Real prices from the store, checked today.</p>`, '<form method="dialog"><button class="btn pri">Keep looking</button></form>');
}

const go = (h) => { if (location.hash === '#' + h) draw(); else location.hash = h; };
const seg = () => `<div class="seg" role="group" aria-label="Show clothes for">${['women', 'men'].map((g) => `<button data-gender="${g}" aria-pressed="${me.gender === g}">${g === 'men' ? 'Men' : 'Women'}</button>`).join('')}</div>`;
const top = (t = '') => `<div class="bar"><a class="back" href="#home">${I.back}Home</a>${t}</div>`;
const load = (t, s = '') => `<div class="load" role="status"><div class="spin"></div><h2>${t}</h2><p class="mu">${s}</p></div>`;
const err = (m, again) => `<div class="load"><h2 class="big">That did not work</h2><p>${esc(m)}</p><div class="stack">${again ? `<button class="btn pri" data-do="${again}">Try again</button>` : ''}<a class="btn sec" href="#chat">Describe it instead</a></div></div>`;
const shopTile = (s) => `<button class="shop" data-shop="${esc(s.n)}" aria-pressed="${me.shops.includes(s.n)}">${s.l ? `<img src="/logos/${s.l}" alt=""><small>${esc(s.n)}</small>` : esc(s.n)}</button>`;
const shopsFor = () => STORES.filter((s) => s.g === 'b' || s.g === (me.gender === 'men' ? 'm' : 'w'));

const pages = {
  setup() {
    app.className = 'setup';
    return `<div class="bar"><span class="logo" role="img" aria-label="flux">fx</span></div><h1><span>Let's find</span> <span>your size</span></h1>
    <h2>Who are you shopping for?</h2>${seg()}<h2>Your usual size</h2><div class="chips">${SIZES.map((s) => `<button class="chip" data-size="${s}" aria-pressed="${me.size === s}">${s}</button>`).join('')}</div>
    <p class="mu" style="margin-top:14px">This stays on your phone. We use it to check if things are in stock.</p><div class="stick"><button class="btn pri" data-do="setup2">Next</button></div>`;
  },
  shops() {
    const first = !me.ready; if (first) app.className = 'setup';
    return `${first ? `<div class="bar"><a class="back" href="#setup">${I.back}Size</a></div>` : top(seg())}<h1>Pick shops you like</h1><input class="field" id="q" type="search" placeholder="Search shops" aria-label="Search shops"><p class="mu" id="count" style="margin:12px 0" aria-live="polite"></p><div class="shops" id="grid"></div>
    ${first ? '<div class="stick"><button class="btn pri" data-do="ready">Done</button></div>' : ''}`;
  },
  home() {
    return `<div class="hero" id="hero"><div class="bar"><span class="logo" role="img" aria-label="flux">fx</span>${seg()}</div>
    <div><h1><span>Saw it.</span> <span>Want it.</span> <span>Find it.</span></h1><div class="two"><button class="btn pri" data-do="photo">${I.pic}Screenshot</button><button class="btn pri" data-do="snap">${I.cam}Take picture</button><a class="btn sec" href="#chat">${I.pen}Describe it</a></div></div></div>
    <p class="note mu">We send your photo to an AI and a shop search to find matches. flux deletes its copy after the search.</p>
    <div id="fresh"></div>
    <h2>Shops</h2><input class="field" id="q" type="search" placeholder="Search shops" aria-label="Search shops"><p class="mu" id="count" style="margin:12px 0" aria-live="polite"></p><div class="shops" id="grid"></div>`;
  },
  photo() {
    if (!look) return go('home'), '';
    if (look.error) return top() + err(look.error, 'again');
    if (!look.items) return top() + `<div class="photo"><img src="${look.image}" alt="Your screenshot"></div>` + load('Finding every piece', 'This takes about 5 seconds.');
    if (!look.items.length) return top() + err('We could not see any clothes in that photo. Try one with better light or less text on top.');
    const n = look.picked.size;
    return top() + `<div class="photo"><img src="${look.image}" alt="Your screenshot">${look.items.map((i, k) => `<button class="box" data-pick="${k}" aria-pressed="${look.picked.has(k)}" aria-label="${k + 1}, ${esc(i.name)}" style="left:${i.box[0] * 100}%;top:${i.box[1] * 100}%;width:${(i.box[2] - i.box[0]) * 100}%;height:${(i.box[3] - i.box[1]) * 100}%;z-index:${100 - Math.round((i.box[2] - i.box[0]) * (i.box[3] - i.box[1]) * 99)}"><b>${k + 1}</b></button>`).join('')}</div>
    <div class="bar" style="margin-top:16px"><h2 style="margin:0">We see ${look.items.length} ${look.items.length === 1 ? 'thing' : 'things'}</h2><button class="back" data-do="all">${n === look.items.length ? 'Clear all' : 'Pick all'}</button></div>
    ${look.items.map((i, k) => `<button class="row ${look.picked.has(k) ? 'on' : ''}" data-pick="${k}" aria-pressed="${look.picked.has(k)}"><img src="${i.thumb}" alt=""><div><b>${k + 1}. ${esc(i.name)}</b>${i.person ? `<span class="mu">${esc(i.person)}</span>` : ''}</div><span class="tick">${I.tick}</span></button>`).join('')}
    <div class="stick stack"><button class="btn pri" data-do="find" ${n ? '' : 'disabled'}>${n === look.items.length && n > 1 ? `Find all ${n}` : n ? `Find ${n}` : 'Pick something to find'}</button></div>
    `;
  },
  results() {
    if (!run) return go('home'), '';
    const t = run.tabs[run.at];
    const tabs = run.tabs.length > 1 ? `<div class="tabsx" role="group" aria-label="Your pieces">${run.tabs.map((x, k) => `<button class="chip" data-tab="${k}" aria-pressed="${k === run.at}">${esc(x.name)}</button>`).join('')}</div>` : '';
    let body;
    if (t.state === 'wait') body = `<div class="load"><h2 class="big">${esc(t.name)}</h2><p>We have not searched for this one yet.</p><button class="btn pri" data-do="search">Search for it</button></div>`;
    else if (t.state === 'busy') body = load('Looking through shops', t.deep ? 'Now your favorite shops. This can take up to a minute.' : deepOn ? 'Photo search, TikTok Shop, Shein, Amazon and more. About 30 seconds.' : 'We check every link before we show it.');
    else if (t.state === 'bad') body = err(t.error, 'search');
    else body = results(t);
    return top() + tabs + body;
  },
  chat() {
    if (!chat.turns.length) return `${top()}<h1 class="mid">What are you looking for?</h1>${box()}<h2>Try one of these</h2><div class="chips">${['Off-white trench coat with a fake fur collar', 'Cozy oversized sweater under $50', 'Black boots for a wedding guest'].map((t) => `<button class="chip" data-say="${t}">${t}</button>`).join('')}</div>`;
    return `<div class="bar"><a class="back" href="#home">${I.back}Home</a><button class="back" data-do="newchat">New chat</button></div><div class="talk" role="log">${chat.turns.map(turn).join('')}${chat.busy ? `<div class="fx"><p class="dots" role="status">${chat.busy}</p></div>` : ''}</div><div class="stick">${box('Try "longer"')}</div>`;
  },
  bag() {
    if (!me.bag.length) return top() + `<h1>Your bag is empty</h1><p>Save things you find and they will wait here.</p><button class="btn pri" data-do="photo">${I.pic}Add a screenshot</button>`;
    const by = Object.groupBy ? Object.groupBy(me.bag, (i) => i.shop) : me.bag.reduce((o, i) => ((o[i.shop] ??= []).push(i), o), {});
    const sum = me.bag.reduce((a, i) => a + (+i.price || 0), 0), a = me.address, has = a.address1 && a.zip;
    return top() + `<h1>Your bag</h1>${Object.entries(by).map(([s, l]) => `<h2>${esc(s)}</h2>${l.map((i) => `<div class="row"><img src="${link(i.image)}" alt=""><div><b>${esc(i.title)}</b>${money(i.price)}${i.size ? `, size ${esc(i.size)}` : ''}${i.gone ? '<br><b>No longer in the store</b>' : i.stock === 'out' ? '<br><b>Sold out in your size</b>' : ''}${past(i)}<button class="back" data-drop="${esc(i.url)}">Remove</button></div></div>`).join('')}<a class="btn pri" target="_blank" rel="noopener noreferrer" href="${checkout(l)}">Check out at ${esc(s)}</a>`).join('')}
    <h2>Total ${money(sum)}</h2><p class="mu">Before shipping and tax. You pay on each store's own page. flux never sees your card.</p>
    <h2>Your details</h2><p>${has ? `${esc(a.first_name)} ${esc(a.last_name)}, ${esc(a.address1)}, ${esc(a.city)} ${esc(a.province)} ${esc(a.zip)}` : 'Save your address once and copy it at any store.'}</p><div class="stack">${has ? '<button class="btn sec" data-do="copy">Copy my address</button>' : ''}<a class="btn sec" href="#me">${has ? 'Change my details' : 'Add my details'}</a></div>`;
  },
  me() {
    const f = [['email', 'Email', 'email', 'email'], ['first_name', 'First name', 'text', 'given-name'], ['last_name', 'Last name', 'text', 'family-name'], ['address1', 'Street address', 'text', 'address-line1'], ['address2', 'Apartment', 'text', 'address-line2'], ['city', 'City', 'text', 'address-level2'], ['province', 'State', 'text', 'address-level1'], ['zip', 'ZIP code', 'text', 'postal-code']];
    return top() + `<h1>You</h1><h2 style="margin-top:0">Size</h2><div class="chips">${SIZES.map((s) => `<button class="chip" data-size="${s}" aria-pressed="${me.size === s}">${s}</button>`).join('')}</div>
    <h2>Address</h2><p class="mu">Saved only on this phone. Never type a card number here.</p><form id="addr">${f.map(([k, l, t, c]) => `<label>${l}<input class="field" name="${k}" type="${t}" autocomplete="${c}" maxlength="120" value="${esc(me.address[k])}"></label>`).join('')}
    <label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" name="fill" style="width:24px;height:24px" ${me.address.fill ? 'checked' : ''}>Send my address to the store when I tap Check out</label><button class="btn pri">Save</button></form>
    <h2>Your data</h2><button class="btn sec" data-do="wipe">Clear my data</button><p><a href="#about">How flux works, privacy and money</a></p>`;
  },
  about() {
    const s = [['What flux does', 'Show flux a screenshot, take a picture, or describe something. It names each piece, searches shops for similar items, and checks prices and stock where the store allows it. You buy on the store\'s own page. flux never takes your payment.'],
      ['Your photo', 'Your photo goes to an AI on Cloudflare that names the clothes. A cut-out of each piece goes to Shopify\'s product search. When the wider search is on, the cut-out also goes to Google image search through a service called Apify, and the search words go to TikTok Shop, Shein, Amazon and Google Shopping. flux deletes its copy of the cut-out when that search ends, or after about 5 minutes at most. flux does not save your full photo. Other people can be in a photo, so ask before you take one of someone.'],
      ['Your details', 'Your size, favorite shops, bag and address stay on this phone. Your size and favorite shops go with each search so flux can check stock and look there first. Your address goes to a store only if you turn that on and tap Check out. To keep daily limits fair, flux keeps a scrambled code made from your internet address, and clears old ones.'],
      ['How flux makes money', 'Today it makes none. Later, a store may pay flux a small commission when you buy through a link. If that starts, flux will say so next to those links.'],
      ['Mistakes', 'AI gets things wrong. Matches are similar items unless you confirm them yourself, so check the photos, price and size at the store. Store names and logos belong to their owners, and flux is not run by them.']];
    return top() + `<h1>How flux works</h1>${s.map(([h, t]) => `<h2>${h}</h2><p>${t}</p>`).join('')}`;
  },
};

const ST = { sure: 'In stock for sure', maybe: 'Might be in stock', check: 'Check the store', out: 'Sold out' };
// Where this price sits among the matches we found.
function worth(i, all) {
  const p = all.filter((x) => x.price && x.stock !== 'out').map((x) => x.price).sort((a, b) => a - b); if (!i.price || p.length < 4 || p[0] === p.at(-1)) return '';
  const at = (i.price - p[0]) / (p.at(-1) - p[0]), under = p.filter((x) => x > i.price).length;
  return `<div class="worth"><b>${under ? `Costs less than ${under} of the ${p.length - 1} other matches` : 'The highest price here'}</b><div><i style="left:${Math.round(Math.min(1, Math.max(0, at)) * 100)}%"></i></div><p><span>${money(p[0])}</span><span>${money(p.at(-1))}</span></p></div>`;
}
function card(i, rank, all = []) {
  const saved = me.bag.some((b) => b.url === i.url), when = i.checked ? ` Checked at ${new Date(i.checked).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '';
  const old = me.seen[i.url], moved = old && i.price && old.p !== i.price ? `<br>You saw it at ${money(old.p)} on ${esc(old.d)}.` : '';
  return `<article class="card"><div class="ph"><img src="${link(i.image)}" alt="" loading="lazy">${rank ? `<span class="rank">${rank}</span>` : ''}</div><div class="in">${i.like >= 9 ? '<span class="st sure">Looks almost the same</span>' : i.like >= 7 ? '<span class="st maybe">Close look-alike</span>' : ''}<h3>${esc(i.title)}</h3><p class="mu">${esc(i.shop)}</p><p class="p">${money(i.price)} ${i.was ? `<s>${money(i.was)}</s>` : ''}</p>
  <span class="st ${i.stock}">${ST[i.stock]}</span><p class="note">${esc(i.note)}.${when}</p>${worth(i, all)}<div class="sale"><b>${esc(i.sale.title)}</b>${esc(i.sale.why)}${moved}</div>
  <div class="two"><a class="btn pri" target="_blank" rel="noopener noreferrer" href="${link(i.url)}">Open tab</a><button class="btn sec" data-save="${esc(i.url)}">${saved ? 'Saved' : 'Add to bag'}</button></div></div></article>`;
}
// TikTok Shop and Shein have no free search for apps, so these open their own search with the words filled in.
function elsewhere(q) {
  if (deepOn) return '';
  q = q || '';
  const w = encodeURIComponent(`${me.gender === 'men' && !/\bmen/i.test(q) ? 'men ' : ''}${q}`.slice(0, 90)), out = (n, u) => `<a class="btn sec" target="_blank" rel="noopener noreferrer" href="${u}">${n}</a>`;
  return `<h2>Look on your other favorites</h2><div class="two">${out('TikTok Shop', `https://www.tiktok.com/search?q=${w}`)}${out('Shein', `https://us.shein.com/pdsearch/${w}/`)}</div><p class="note mu">These open their own search. On TikTok, tap the Shop tab. flux cannot check their stock or prices yet.</p>`;
}
function results(t) {
  const { results: r, best: b } = t.data; if (!r.length) return err('No shop had a good match with a working link.', 'search') + elsewhere(t.short || t.query);
  const names = [['closest', 'Closest'], ['cheapest', 'Cheapest'], ['priciest', 'Most expensive'], ['other', 'Another option']], shown = new Map();
  for (const [k, n] of names) if (b[k]) shown.set(b[k], shown.has(b[k]) ? `${shown.get(b[k])} and ${n.toLowerCase()}` : n);
  const near = r.length && (r[0].like ?? 9) < 6, mine = (i) => me.shops.some((s) => i.shop.toLowerCase().includes(s.toLowerCase()));
  const rest = r.filter((i) => !shown.has(i.url)).sort((x, y) => (x.stock === 'out') - (y.stock === 'out') || (y.like ?? 5) - (x.like ?? 5) || mine(y) - mine(x));
  return `<div class="row"><img src="${t.thumb || link(r[0].image)}" alt=""><div><b>${esc(t.name)}</b><span class="mu">${r.length} matches. ${near ? 'None look very close. Try a clearer photo or describe it.' : 'These look similar. Check the photos before you buy.'}</span></div></div>
  ${[...shown].map(([u, n]) => card(r.find((i) => i.url === u), n, r)).join('')}${elsewhere(t.short || t.query)}${rest.length ? `<h2>More matches</h2>${rest.map((i) => card(i, '', r)).join('')}` : ''}${deepOn && !t.data.wide ? '<p class="note mu">The wider searches are used up for now, so these come from the free search only.</p>' : ''}`;
}
// Shopify stores have a public link that opens a cart with the right size already in it.
function checkout(list) {
  if (!list.every((i) => i.variant)) return link(list[0].url);
  const u = new URL(`/cart/${list.map((i) => i.variant + ':1').join(',')}`, link(list[0].url)), a = me.address;
  if (a.fill) for (const [k, v] of Object.entries(a)) if (v && k !== 'fill') u.searchParams.set(k === 'email' ? 'checkout[email]' : `checkout[shipping_address][${k}]`, v);
  return esc(u.href);
}

function grid() {
  const g = $('#grid'); if (!g) return;
  const q = ($('#q')?.value || '').trim().toLowerCase(), all = shopsFor(), l = all.filter((s) => s.n.toLowerCase().includes(q)).sort((a, b) => (q ? 0 : grid.first.has(b.n) - grid.first.has(a.n)));
  g.innerHTML = l.map(shopTile).join(''); $('#count').textContent = q ? `${l.length} found` : `${all.length} shops, ${me.shops.length} picked`;
}
let feedFor, feedItems, heroPic;
async function fresh() {
  if (feedFor !== me.gender) { feedFor = me.gender; feedItems = null; const g = me.gender; let r = {}; try { r = await api('feed?for=' + g); } catch { /* the page still works without it */ } if (g !== me.gender) return; feedItems = r.items || []; heroPic = r.hero; }
  const el = $('#fresh'); if (!el || !feedItems) return;
  const big = heroPic || feedItems.find((i) => i.image && /coat|jacket|sweater/i.test(i.type))?.image;
  if (big && !$('#hero img')) $('#hero').insertAdjacentHTML('afterbegin', `<img src="${link(big).replace('width=500', 'width=1000')}" alt="">`);
  const row = (t, l) => (l.length ? `<h2>${t}</h2><div class="tilt">${l.map((i) => `<a href="${link(i.url)}" target="_blank" rel="noopener noreferrer"><img src="${link(i.image)}" alt="${esc(i.title)}" loading="lazy">${money(i.price)}${i.was ? ` <s>${money(i.was)}</s>` : ''}</a>`).join('')}</div>` : '');
  const sale = feedItems.filter((i) => i.was).slice(0, 14), types = [['Coats and jackets', /coat|jacket|outerwear/i], ['Sweaters', /sweater|cardigan|knit/i], ['Dresses', /dress/i], ['Jeans and pants', /jean|pant|denim/i], ['Shoes', /shoe|boot|heel|sandal|sneaker/i]];
  el.innerHTML = row('Pick more things', feedItems.filter((i) => !i.was).slice(0, 14)) + row('On sale now', sale) + types.map(([t, r]) => row(t, feedItems.filter((i) => r.test(i.type)).slice(0, 14))).join('');
}

function draw() {
  const p = (location.hash.slice(1) || 'home').replace('describe', 'chat'), name = !me.ready && !['setup', 'shops', 'about'].includes(p) ? 'setup' : pages[p] ? p : 'home';
  app.className = ''; app.innerHTML = pages[name]();
  const t = $('#tabs'); t.hidden = !me.ready;
  t.innerHTML = [['home', 'Home', I.home], ['chat', 'Chat', I.pen], ['bag', `Bag${me.bag.length ? ` (${me.bag.length})` : ''}`, I.bag], ['me', 'You', I.me]].map(([h, n, i]) => `<a href="#${h}" ${h === name ? 'aria-current="page"' : ''}>${i}${n}</a>`).join('');
  grid.first = new Set(me.shops); grid(); if (name === 'home') fresh().then(() => { if (me.ready && $('#fresh')) dealPop(); });
}
addEventListener('hashchange', () => { $('dialog')?.close(); draw(); scrollTo(0, 0); app.focus({ preventScroll: true }); });
const redraw = (page) => { if ((location.hash.slice(1) || 'home') === page) draw(); };

async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = u; await im.decode();
    const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = im.naturalWidth * k; c.height = im.naturalHeight * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(u); }
}
function cut(c, b, max, flip) {
  const p = 0.03, x = Math.max(0, b[0] - p) * c.width, y = Math.max(0, b[1] - p) * c.height, w = Math.min(1, b[2] + p) * c.width - x, h = Math.min(1, b[3] + p) * c.height - y, k = Math.min(max / Math.max(w, h), 2);
  const o = document.createElement('canvas'); o.width = Math.max(1, w * k); o.height = Math.max(1, h * k); const g = o.getContext('2d'); if (flip) { g.translate(o.width, 0); g.scale(-1, 1); } g.drawImage(c, x, y, w, h, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', 0.85);
}
async function read(file) {
  let c; try { c = await shrink(file); } catch { return toast('That file could not be opened. Try a JPG or PNG.'); }
  look = { canvas: c, image: cut(c, [0, 0, 1, 1], 1280) }; go('photo'); await split();
}
async function split() {
  const l = look; l.error = null; redraw('photo');
  try { const { items } = await api('find-all', { image: l.image }); l.items = items.map((i) => ({ ...i, thumb: cut(l.canvas, i.box, 160) })); l.picked = new Set(l.items.map((_, k) => k)); } catch (e) { l.error = e.message; }
  if (look === l) redraw('photo');
}
async function find(t) {
  if (t.state === 'busy') return; t.state = 'busy'; redraw('results');
  try {
    const send = (deep) => api('search', { query: t.query, short: t.short, name: t.name, look: !!t.crop && !t.looked, image: t.crop, flip: t.crop && !t.looked ? t.flip : undefined, max: t.max, deep, shops: STORES.filter((s) => me.shops.includes(s.n)).map(({ n, d }) => ({ n, d })), size: me.size, gender: me.gender });
    t.deep = false; t.data = await send(false); t.looked = true; t.query = t.data.query || t.query; t.short = t.data.short;
    // Nothing looks like the same one yet, so ask the favorite shops by name too.
    if (t.data.wide && t.crop && me.shops.length && !t.data.results.some((i) => i.like >= 9)) {
      t.deep = true; redraw('results');
      try { const more = (await send(true)).results, l = byLook([...t.data.results, ...more]); t.data = { ...t.data, results: l, best: pickBest(l) }; } catch { /* keep what we have */ }
    }
    t.state = 'done';
    const d = new Date().toLocaleDateString([], { month: 'short', day: 'numeric' });
    for (const i of t.data.results) if (i.price && !me.seen[i.url]) me.seen[i.url] = { p: i.price, d };
    me.seen = Object.fromEntries(Object.entries(me.seen).slice(-300)); save();
  } catch (e) { t.state = 'bad'; t.error = e.message; }
  redraw('results');
}
const chatLook = () => { redraw('chat'); if ((location.hash.slice(1)) === 'chat') { const l = document.querySelectorAll('.talk>*'); l[l.length - 1]?.scrollIntoView({ block: chat.turns.at(-1)?.tab ? 'start' : 'end' }); } };
async function say(text, answers = []) {
  const c = chat; if (c.busy) return;
  if (!answers.length) { c.turns.push({ me: text }); if (!c.before) c.text = text; }
  c.busy = 'Thinking'; if (location.hash !== '#chat') location.hash = 'chat'; chatLook();
  try {
    const r = await api('describe', { text: answers.length ? c.text : text, answers, before: answers.length ? '' : c.before });
    if (chat !== c) return;
    if (r.questions.length) { c.turns.push({ text: r.summary, questions: r.questions, answers: [] }); c.busy = ''; return chatLook(); }
    c.before = r.summary; c.busy = 'Looking through shops'; chatLook();
    const t = { name: r.summary, query: r.query, max: r.max, state: 'wait' }; await find(t); if (chat !== c) return;
    c.turns.push(t.state === 'bad' ? { text: t.error } : { text: r.summary, tab: t, show: 'best' });
  } catch (e) { if (chat === c) c.turns.push({ text: e.message }); }
  c.busy = ''; chatLook();
}
// Cheaper and "in my size" only sort what we already found, so they do not use up a search.
function narrow(t, show) {
  const { results: r, best: b } = t.data, ok = r.filter((i) => i.stock !== 'out');
  if (show === 'cheap') { const c = r.find((i) => i.url === b.closest)?.price; return ok.filter((i) => i.price && (!c || i.price < c)).sort((x, y) => x.price - y.price).slice(0, 6); }
  if (show === 'size') return ok.filter((i) => i.stock === 'sure').slice(0, 6);
  return [...new Set([b.closest, b.cheapest, b.other, b.priciest])].filter(Boolean).map((u) => r.find((i) => i.url === u));
}
function turn(t, n) {
  if (t.me) return `<div class="mine"><p>${esc(t.me)}</p></div>`;
  let more = ''; const last = n === chat.turns.length - 1 && !chat.busy;
  if (t.questions && last) more = t.questions.map((q, k) => `<p class="q">${esc(q.q)}</p><div class="chips">${q.choices.map((c) => `<button class="chip" data-ans="${k}" data-c="${esc(c)}" aria-pressed="${t.answers[k] === c}">${esc(c)}</button>`).join('')}</div>`).join('') + '<button class="btn pri" data-do="answers" style="margin-top:14px">Find it</button>';
  else if (t.questions) more = `<p class="mu">${t.answers.filter(Boolean).map(esc).join(', ')}</p>`;
  if (t.tab) {
    const l = narrow(t.tab, t.show), b = t.tab.data.best, name = (i) => (i.url === b.closest ? 'Closest' : i.url === b.cheapest ? 'Cheapest' : i.url === b.priciest ? 'Most expensive' : 'Another option');
    more = l.length ? `<div class="strip">${l.map((i) => `<a href="${link(i.url)}" target="_blank" rel="noopener noreferrer"><img src="${link(i.image)}" alt=""><small>${t.show === 'best' ? name(i) : esc(i.shop)}</small><b>${money(i.price)}</b><span>${esc(i.title)}</span><span class="st ${i.stock}">${ST[i.stock]}</span></a>`).join('')}</div>` : `<p>${t.show === 'size' ? 'None of these showed your size in stock for sure.' : 'Nothing cheaper in these matches.'}</p>`;
    if (last) more += `<div class="chips"><button class="chip" data-show="cheap">Cheaper</button><button class="chip" data-show="size">In my size</button>${['Different color', 'More casual', 'Dressier'].map((x) => `<button class="chip" data-say="${x}">${x}</button>`).join('')}</div>`;
    more += `<button class="btn sec" data-see="${n}" style="margin-top:12px">Compare all ${t.tab.data.results.length}</button>`;
  }
  return `<div class="fx"><p>${esc(t.text)}</p>${more}</div>`;
}
const box = (hint = 'Describe it, or add a photo') => `<form class="ask"><textarea name="say" rows="1" maxlength="400" placeholder="${esc(hint)}" aria-label="Tell flux what you want"></textarea><button type="button" data-do="photo" aria-label="Add a photo">${I.pic}</button><button class="send" aria-label="Send">${icon('<path d="M12 19V5M6 11l6-6 6 6"/>')}</button></form>`;

const acts = {
  photo: () => $('#file').click(), snap: () => $('#snap').click(), again: split,
  setup2: () => (me.gender && me.size ? go('shops') : toast('Pick who you shop for and your size.')),
  ready: () => { me.ready = true; save(); go('home'); },
  all: () => { look.picked = look.picked.size === look.items.length ? new Set() : new Set(look.items.map((_, k) => k)); draw(); },
  async find() {
    run = { at: 0, tabs: [...look.picked].sort((a, b) => a - b).map((k) => { const i = look.items[k]; return { name: i.name, query: i.query, crop: cut(look.canvas, i.box, 900), flip: cut(look.canvas, i.box, 700, true), thumb: i.thumb, state: 'wait' }; }) };
    go('results'); const r = run, q = [...r.tabs]; const work = async () => { while (q.length && run === r) { const t = q.shift(); await find(t); if (/free searches/.test(t.error || '')) q.length = 0; } };
    await Promise.all([work(), work()]);
  },
  search: () => find(run.tabs[run.at]),
  newchat: () => { chat = freshChat(); draw(); },
  answers: () => { const t = chat.turns.at(-1); say('', t.questions.map((q, k) => ({ q: q.q, a: t.answers[k] || 'No preference' }))); },
  copy: async () => { const a = me.address; try { await navigator.clipboard.writeText([`${a.first_name || ''} ${a.last_name || ''}`.trim(), a.address1, a.address2, `${a.city || ''}, ${a.province || ''} ${a.zip}`].filter(Boolean).join('\n')); toast('Address copied.'); } catch { toast('Your browser did not allow copying.'); } },
  wipe: () => { if (confirm('Clear your size, shops, bag and address from this phone?')) { localStorage.removeItem(KEY); location.hash = ''; location.reload(); } },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.do) acts[d.do]();
  else if (d.gender) { me.gender = d.gender; save(); draw(); }
  else if (d.size) { me.size = d.size; save(); draw(); }
  else if (d.shop) { me.shops = me.shops.includes(d.shop) ? me.shops.filter((s) => s !== d.shop) : [...me.shops, d.shop]; save(); b.setAttribute('aria-pressed', me.shops.includes(d.shop)); $('#count').textContent = `${shopsFor().length} shops, ${me.shops.length} picked`; }
  else if (d.pick) { const k = +d.pick; look.picked.has(k) ? look.picked.delete(k) : look.picked.add(k); draw(); }
  else if (d.tab) { run.at = +d.tab; draw(); }
  else if (d.ans) { const a = chat.turns.at(-1).answers; a[d.ans] = a[d.ans] === d.c ? undefined : d.c; const y = scrollY; draw(); scrollTo(0, y); }
  else if (d.say) say(d.say);
  else if (d.show) { const t = chat.turns.findLast((x) => x.tab); chat.turns.push({ me: b.textContent }, { text: d.show === 'cheap' ? 'These cost less than the closest match.' : 'These have your size in stock.', tab: t.tab, show: d.show }); chatLook(); }
  else if (d.see) { run = { at: 0, tabs: [chat.turns[d.see].tab] }; go('results'); }
  else if (d.save) { const i = run.tabs[run.at].data.results.find((x) => x.url === d.save); if (me.bag.some((x) => x.url === i.url)) return go('bag'); me.bag.push({ title: i.title, shop: i.shop, url: i.url, image: i.image, price: i.price, variant: i.variant, size: i.stock === 'sure' ? me.size : '', stock: i.stock, live: !!i.live, history: i.live && i.price ? [[today(), i.price]] : [] }); save(); draw(); toast(i.live ? 'Added. We will tell you if the price drops.' : 'Added to your bag.'); }
  else if (d.drop) { me.bag = me.bag.filter((x) => x.url !== d.drop); save(); draw(); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.name === 'say') { e.preventDefault(); e.target.form.requestSubmit(); } });
document.addEventListener('input', (e) => { if (e.target.name === 'say') { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'; } if (e.target.id === 'q') grid(); });
document.addEventListener('submit', (e) => { if (e.target.method === 'dialog') return; e.preventDefault(); const f = new FormData(e.target);
  if (e.target.matches('.ask')) { const t = String(f.get('say')).trim(); return t.length < 2 ? toast('Tell me a little more about it.') : say(t); }
  me.address = Object.fromEntries([...f].map(([k, v]) => [k, String(v).trim()])); save(); toast('Saved on this phone.'); });
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.src) e.target.style.visibility = 'hidden'; }, true);
for (const id of ['#file', '#snap']) $(id).addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) read(f); });
document.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f && me.ready) read(f); });
draw();
if (me.ready) watchBag();
addEventListener('visibilitychange', () => { if (!document.hidden && me.ready) watchBag(); });
api('status').then((r) => { deepOn = r.deep; }).catch(() => {});
