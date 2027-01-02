import { STORES } from './stores.js';
import { pickBest, byLook } from './pick.js';
import * as past from './history.js';
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (n) => (n == null ? 'Price on store page' : '$' + (+n).toLocaleString('en-US', Number.isInteger(+n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const link = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : '#'; } catch { return '#'; } };
const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  clock: icon('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), pic: icon('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.6"/><path d="M4.5 17l4.5-4 3 2.5 3.5-3.5 4 4"/>'), cam: icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>'), pen: icon('<path d="M4 20l1-5L16 4l4 4L9 19z"/>'),
  back: icon('<path d="M15 5l-7 7 7 7"/>'), home: icon('<path d="M4 11l8-7 8 7v9H4z"/>'), bag: icon('<path d="M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0"/>'),
  me: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'), tick: icon('<path d="M5 12l5 5 9-10"/>'), look: icon('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'), shop: icon('<path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/>'), plus: icon('<path d="M12 5v14M5 12h14"/>'), chat: icon('<path d="M4 5h16v11H11l-5 4v-4H4z"/>'), x: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
};
const SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3X'];

// Everything personal stays in this browser.
const KEY = 'flux1';
let me = { gender: '', size: '', shops: [], bag: [], seen: {}, address: {} };
try { me = { ...me, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* first visit */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); return true; } catch { toast('This browser is not saving your choices.'); } };
let look = null;      // { id, image, items, picked }
let deepOn = false;   // is the wider Google search connected
let run = null;       // { id, kind, tabs: [{ name, query, thumb, state, data }], at }
let saved = null;     // past searches, newest first
const freshChat = () => ({ turns: [], before: '', text: '', busy: '' });
let chat = freshChat();

let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3200); }
async function api(path, body) {
  let r;
  try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(75000) } : {}); }
  catch (e) { throw Object.assign(new Error(e.name === 'TimeoutError' ? 'That took too long. Please try again.' : 'You seem to be offline. Check your internet and try again.'), { net: e.name !== 'TimeoutError' }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || 'Something went wrong. Please try again.');
  return d;
}

// Pop-ups. Only for real price drops and real sales.
function pop(title, body, button) {
  if ($('dialog')) return; const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog"><button class="x" aria-label="Close">${I.x}</button></form>${title ? `<h2 class="big">${title}</h2>` : ''}${body}${button}`;
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('a')) d.close(); });
  // The phone's Back button closes this instead of leaving the page.
  history.pushState({ pop: 1 }, ''); d.addEventListener('close', () => { if (history.state?.pop) history.back(); });
  document.body.append(d); d.showModal();
}
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const dayName = (s) => new Date(s + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
function priceLog(i) {
  const h = i.history || []; if (!h.length) return i.live === false ? '<p class="note">This store does not let us watch its price.</p>' : '';
  const low = Math.min(...h.map((x) => x[1])), hi = Math.max(...h.map((x) => x[1]));
  return `<details><summary>Price history</summary>${h.length < 2 ? `<p class="note">${money(h[0][1])} since ${dayName(h[0][0])}, the day you saved it.</p>` : `<p class="note">Lowest ${money(low)}, highest ${money(hi)}</p><ul class="hist">${h.slice(-8).reverse().map(([d, p]) => `<li><span>${dayName(d)}</span><i style="width:${Math.round((p / hi) * 100)}%"></i><b>${money(p)}</b></li>`).join('')}</ul>`}</details>`;
}
async function watchBag() {
  if (!me.bag.length || Date.now() - (me.watched || 0) < 36e5) return;
  let r; try { r = (await api('watch', { items: me.bag.map(({ url, price, size }) => ({ url, price, size: size || me.size })) })).items; } catch { return; }
  me.watched = Date.now(); const drops = [];
  for (const n of r) {
    const i = me.bag.find((x) => x.url === n.url); if (!i) continue;
    if (n.gone) { i.gone = true; continue; }
    if (n.live && n.price < i.price) drops.push({ ...i, now: n.price });
    if (n.live) { if (n.price !== i.history?.at(-1)?.[1]) i.history = [...(i.history || []).filter((h) => h[0] !== today()), [today(), n.price]].slice(-60); i.price = n.price; } i.live = n.live; i.stock = n.stock; if (n.variant) i.variant = n.variant;
  }
  save(); if (location.hash === '#bag') draw();
  if (drops.length && typing()) return toast(drops.length > 1 ? `${drops.length} prices dropped in your bag.` : 'A price dropped in your bag.');
  if (drops.length) { $('dialog')?.close(); setTimeout(() => pop(drops.length > 1 ? `${drops.length} prices dropped` : 'The price dropped', drops.slice(0, 4).map((i) => `<div class="row"><img src="${link(i.image)}" alt=""><div><b>${esc(i.title)}</b>Now ${money(i.now)} <s>${money(i.price)}</s></div></div>`).join(''), '<a class="btn pri" href="#bag">See my bag</a>')); }
}
function dealPop() {
  const day = new Date().toDateString(); if (me.dealDay === day || $('dialog') || typing()) return;
  // One store with at least three things on sale, so the headline is true for everything shown.
  const off = (feedItems || []).filter((i) => i.was > i.price).sort((a, b) => a.price / a.was - b.price / b.was), shop = off.find((i) => off.filter((x) => x.shop === i.shop).length > 2)?.shop, s = off.filter((i) => i.shop === shop); if (s.length < 3) return;
  me.dealDay = day; save();
  pop(`Up to ${Math.floor((1 - s[0].price / s[0].was) * 100)}% off at ${esc(s[0].shop)}`, `<div class="deal">${s.slice(0, 3).map((i) => `<a href="${link(i.url)}" target="_blank" rel="noopener noreferrer"><img src="${link(i.image)}" alt="${esc(i.title)}">${money(i.price)} <s>${money(i.was)}</s></a>`).join('')}</div><p class="mu">Real prices from the store, checked today.</p>`, '<form method="dialog"><button class="btn pri">Keep looking</button></form>');
}

const go = (h) => {
  if (history.state?.pop) return location.replace('#' + h);
  if (location.hash === '#' + h) draw(); else location.hash = h; };
const seg = () => `<div class="seg" role="group" aria-label="Show clothes for">${['women', 'men'].map((g) => `<button data-gender="${g}" aria-pressed="${me.gender === g}">${g === 'men' ? 'Men' : 'Women'}</button>`).join('')}</div>`;
const bagBtn = () => `<a class="ib" href="#bag" aria-label="Bag, ${me.bag.length} saved">${I.bag}${me.bag.length ? `<b>${me.bag.length}</b>` : ''}</a>`;
const top = (t = '', to = 'home') => `<header class="top"><a class="ib" href="#${to}" aria-label="Back">${I.back}</a><h1>${t}</h1>${me.ready ? bagBtn() : '<span class="ib"></span>'}</header>`;
const pic = (u, w) => link(u).replace(/([?&]width=)\d+/, '$1' + w);
const load = (t, s = '') => `<div class="load" role="status"><div class="spin"></div><h2>${t}</h2><p class="mu">${s}</p></div>`;
const LIMIT = /tomorrow/;
const err = (m, again, title = 'That did not work') => `<div class="load"><h2>${title}</h2><p>${esc(m)}</p><div class="stack">${again && !LIMIT.test(m) ? `<button class="btn pri" data-do="${again}">${again === 'open' ? 'Try another photo' : 'Try again'}</button>` : ''}<a class="btn sec" href="#chat">Describe it instead</a></div></div>`;
const badge = (s) => (s.l ? `<img src="/logos/${s.l}" alt="">` : esc(plain(s.n)[0]));
const storeRow = (s) => { const on = me.shops.includes(s.n); return `<div class="store"><a href="https://${s.d}" target="_blank" rel="noopener noreferrer"><i>${badge(s)}</i>${esc(s.n)}</a><button class="fol" data-shop="${esc(s.n)}" aria-pressed="${on}" aria-label="Follow ${esc(s.n)}">${on ? 'Following' : 'Follow'}</button></div>`; };
const plain = (n) => n.replace(/^[^a-z0-9]+/i, '');
const az = (a, b) => plain(a.n).localeCompare(plain(b.n), 'en', { sensitivity: 'base' });
const bare = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const follows = () => shopsFor().filter((s) => me.shops.includes(s.n)).length;
const shopsFor = () => STORES.filter((s) => s.g === 'b' || s.g === (me.gender === 'men' ? 'm' : 'w')).sort(az);

const pages = {
  setup() {
    app.className = 'setup';
    return `<span class="logo" style="font:400 46px/.8 var(--f)" role="img" aria-label="flux">fx</span><h1>Let's find your size</h1>
    <h2>Who are you shopping for?</h2>${seg()}<h2>Your usual size</h2><div class="chips">${SIZES.map((s) => `<button class="chip" data-size="${s}" aria-pressed="${me.size === s}">${s}</button>`).join('')}</div>
    <p class="mu" style="margin-top:14px">We use it to check what is in stock. It stays on your phone.</p><div class="stick"><button class="btn pri" data-do="setup2">Next</button></div>`;
  },
  shops() {
    const first = !me.ready, find = `<label class="find" style="margin:${first ? '0 0 8px' : '0'};font-weight:400">${I.look}<input id="q" type="search" placeholder="Search stores" aria-label="Search stores"></label>`; if (first) app.className = 'setup';
    return `${first ? `<a class="tx" href="#setup">${I.back}Size</a><h1 style="margin-top:6px">Follow stores you like</h1>${find}` : `<header class="top">${find}${bagBtn()}</header><div style="padding-top:12px">${seg()}</div>`}<p class="mu note" id="count" style="margin:12px 0 0" aria-live="polite"></p><div class="az" id="grid"></div>
    ${first ? '<div class="stick"><button class="btn pri" data-do="ready">Done</button></div>' : ''}`;
  },
  home() {
    return `<header class="top"><a class="logo" href="#home" aria-label="flux home">fx</a><form class="find" data-look>${I.look}<input name="say" type="search" enterkeyhint="search" maxlength="400" placeholder="Describe it" aria-label="Describe what you want"><button type="button" class="ib" data-do="open" aria-label="Search with a photo">${I.cam}</button></form><a class="ib" href="#me" aria-label="You">${I.me}</a>${bagBtn()}</header>
    <div class="line" role="group" aria-label="Show">${Object.keys(CATS).map((c) => `<button data-cat="${c}" aria-pressed="${cat === c}">${c}</button>`).join('')}</div>
    ${cat === 'For you' ? `<div class="hero" id="hero"><h1><span>Saw it.</span> <span>Want it.</span> <span>Find it.</span></h1><div class="two"><button class="btn sec" data-do="photo">${I.pic}Screenshot</button><button class="btn pri" data-do="snap">${I.cam}Take picture</button></div></div><div id="recent">${recent()}</div>` : ''}<div id="fresh">${load('Getting new things')}</div>`;
  },
  photo() {
    if (!look) return comeBack('photo');
    if (look.error) return top('Your photo') + err(look.error, 'again');
    if (!look.items) return top('Your photo') + `<div class="photo"><img src="${look.image}" alt="Your screenshot"></div>` + load('Finding every piece', 'This takes 5 to 10 seconds.');
    if (!look.items.length) return top('Your photo') + err('We could not see any clothes in that photo. Try one with better light or less text on top.', 'open', 'No clothes found');
    const n = look.picked.size;
    return top('Your photo') + `<div class="photo"><img src="${look.image}" alt="Your screenshot">${look.items.map((i, k) => i.box && `<button class="box" data-pick="${k}" aria-pressed="${look.picked.has(k)}" aria-label="${k + 1}, ${esc(i.name)}" style="left:${i.box[0] * 100}%;top:${i.box[1] * 100}%;width:${(i.box[2] - i.box[0]) * 100}%;height:${(i.box[3] - i.box[1]) * 100}%;z-index:${100 - Math.round((i.box[2] - i.box[0]) * (i.box[3] - i.box[1]) * 99)}"><b>${k + 1}</b></button>`).filter(Boolean).join('')}</div>
    <div class="hd"><h2>We see ${look.items.length} ${look.items.length === 1 ? 'thing' : 'things'}</h2><button class="tx" data-do="all">${n === look.items.length ? 'Clear all' : 'Pick all'}</button></div>
    ${look.items.map((i, k) => `<button class="row ${look.picked.has(k) ? 'on' : ''}" data-pick="${k}" aria-pressed="${look.picked.has(k)}"><img src="${i.thumb}" alt=""><div><b>${k + 1}. ${esc(i.name)}</b>${i.person ? `<span class="mu">${esc(i.person)}</span>` : ''}</div><span class="tick">${I.tick}</span></button>`).join('')}
    <form class="miss" data-miss><label for="miss">Did we miss something?</label><div><input class="field" id="miss" name="piece" maxlength="60" placeholder="Like white jeans" autocomplete="off"><button class="btn sec">Add</button></div></form>
    <div class="stick stack"><button class="btn pri" data-do="find" ${n ? '' : 'disabled'}>${n === look.items.length && n > 1 ? `Find all ${n}` : n ? `Find ${n}` : 'Pick something to find'}</button></div>
    `;
  },
  results() {
    if (!run) return comeBack('results');
    const t = run.tabs[run.at];
    const tabs = run.tabs.length > 1 ? `<div class="line" role="group" aria-label="Your pieces">${run.tabs.map((x, k) => `<button data-tab="${k}" aria-pressed="${k === run.at}">${esc(tabName(x))} ${x.state === 'busy' || x.more ? '<i class="dot" role="img" aria-label="loading"></i>' : x.state === 'bad' ? '<span class="n bad" aria-label="did not load">!</span>' : x.state === 'done' ? `<span class="n">${x.data.results.length + (x.pending?.length || 0)}</span>` : ''}</button>`).join('')}</div>` : '';
    let body;
    if (t.state === 'wait') body = `<div class="load"><h2>${esc(t.name)}</h2><p>We have not searched for this one yet.</p><button class="btn pri" data-do="search">Search for it</button></div>`;
    else if (t.state === 'busy') body = load('Getting your first matches', 'More shops get added after that.');
    else if (t.state === 'bad') body = err(t.error, 'search');
    else body = results(t);
    return top('Matches', run.kind === 'chat' ? (chat.turns.some((x) => x.tab === t) ? 'chat' : 'history') : look?.id === run.id ? 'photo' : 'history') + tabs + body;
  },
  chat() {
    if (!chat.turns.length) return `${top('Chat')}<h1 class="mid">What are you looking for?</h1>${box()}<h2>Try one of these</h2><div class="chips">${['Off-white trench coat with a fake fur collar', 'Cozy oversized sweater under $50', 'Black boots for a wedding guest'].map((t) => `<button class="chip" data-say="${t}">${t}</button>`).join('')}</div>`;
    return `<header class="top"><a class="ib" href="#home" aria-label="Back">${I.back}</a><h1>Chat</h1><button class="ib" data-do="newchat" aria-label="New chat">${I.plus}</button></header><div class="talk" role="log">${chat.turns.map(turn).join('')}${chat.busy ? `<div class="fx"><p class="dots" role="status">${chat.busy}</p></div>` : ''}</div><div class="stick">${box('Try "longer"')}</div>`;
  },
  history() {
    if (!saved) { loadSaved(); return top('History') + load('Opening your searches'); }
    if (!saved.length) return top('History') + `<h1>No searches yet</h1><p>Every photo and description you search shows up here, so you can come back to it.</p><button class="btn pri" data-do="open">${I.cam}Find something</button>`;
    let day = '';
    return top('History') + saved.map((r) => { const d = when(r.at), h = d === day ? '' : `<h2>${d}</h2>`; day = d; return `${h}<div class="row hs"><button data-old="${r.id}">${cover(r)}<span><b>${esc(nameOf(r))}</b><span class="mu">${sayCount(r)}</span></span></button><button class="ib" data-forget="${r.id}" aria-label="Delete ${esc(nameOf(r))}">${I.x}</button></div>`; }).join('') + '<p class="note mu" style="margin-top:20px">Saved only on this phone, up to 40 searches. Clearing your browser clears these too.</p>';
  },
  bag() {
    if (!me.bag.length) return top('Bag') + `<h1>Your bag is empty</h1><p>Tap the bag on anything you like. We watch the price for you.</p><button class="btn pri" data-do="photo">${I.pic}Add a screenshot</button>`;
    const by = Object.groupBy ? Object.groupBy(me.bag, (i) => i.shop) : me.bag.reduce((o, i) => ((o[i.shop] ??= []).push(i), o), {});
    const can = me.bag.filter(buyable), sum = can.reduce((a, i) => a + (+i.price || 0), 0), blank = can.filter((i) => !i.price).length, off = me.bag.length - can.length, a = me.address, has = a.address1 && a.zip;
    return top(`Bag (${me.bag.length})`) + `${Object.entries(by).map(([s, l]) => `<h2>${esc(s)}</h2>${l.map((i) => `<div class="row"><a href="${link(i.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(i.title)}"><img src="${link(i.image)}" alt=""></a><div><b><a href="${link(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a></b>${money(i.price)}${i.size && i.variant ? `, size ${esc(i.size)}` : ''}${i.gone ? '<br><b>No longer in the store</b>' : i.stock === 'out' ? '<br><b>Sold out in your size</b>' : ''}${priceLog(i)}<button class="tx" data-drop="${esc(i.url)}">Remove</button></div></div>`).join('')}${buyRow(s, l)}`).join('')}
    <h2>Total ${money(sum)}</h2><p class="mu">${off ? `Leaves out ${off} sold out. ` : ''}${blank ? `${blank} without a price ${blank > 1 ? 'are' : 'is'} not counted. ` : ''}Before shipping and tax. You pay on each store's own page. flux never sees your card.</p>
    <h2>Your details</h2><p>${has ? `${esc(a.first_name)} ${esc(a.last_name)}, ${esc(a.address1)}, ${esc(a.city)} ${esc(a.province)} ${esc(a.zip)}` : 'Save your address once and copy it at any store.'}</p><div class="stack">${has ? '<button class="btn sec" data-do="copy">Copy my address</button>' : ''}<a class="btn sec" href="#me">${has ? 'Change my details' : 'Add my details'}</a></div>`;
  },
  me() {
    const f = [['email', 'Email', 'email', 'email'], ['first_name', 'First name', 'text', 'given-name'], ['last_name', 'Last name', 'text', 'family-name'], ['address1', 'Street address', 'text', 'address-line1'], ['address2', 'Apartment', 'text', 'address-line2'], ['city', 'City', 'text', 'address-level2'], ['province', 'State', 'text', 'address-level1'], ['zip', 'ZIP code', 'text', 'postal-code']];
    return top('You') + `<h2>Shopping for</h2>${seg()}<h2>Size</h2><div class="chips">${SIZES.map((s) => `<button class="chip" data-size="${s}" aria-pressed="${me.size === s}">${s}</button>`).join('')}</div>
    <h2>Address</h2><p class="mu">Saved only on this phone. Never type a card number here.</p><form id="addr">${f.map(([k, l, t, c]) => `<label>${l}<input class="field" name="${k}" type="${t}" autocomplete="${c}" maxlength="120" value="${esc(me.address[k])}"></label>`).join('')}
    <label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" name="fill" style="width:24px;height:24px" ${me.address.fill ? 'checked' : ''}>Send my address to the store when I tap Check out</label><button class="btn pri">Save</button></form>
    <h2>Your data</h2><p><a href="#history">Your past searches</a></p><button class="btn sec" data-do="wipe">Clear my data</button><p><a href="#about">How flux works, privacy and money</a></p>`;
  },
  about() {
    const s = [['What flux does', 'Show flux a screenshot, take a picture, or describe something. It names each piece, searches shops for similar items, and checks prices and stock where the store allows it. You buy on the store\'s own page. flux never takes your payment.'],
      ['Your photo', 'Your photo goes to an AI on Cloudflare that names the clothes. A cut-out of each piece goes to Shopify\'s product search. When the wider search is on, the cut-out also goes to Google image search through a service called Apify, and the search words go to TikTok Shop, Shein, Amazon and Google Shopping. The cut-out can also go to a service called Firecrawl, which looks for it in your favorite stores through Channel3. Some store links open through Channel3 first. flux deletes its copy of the cut-out when that search ends, or after about 5 minutes at most. flux does not keep your photo on a server. Your searches and their photos are saved on this phone so you can go back to them, and you can delete them in History. Other people can be in a photo, so ask before you take one of someone.'],
      ['Your details', 'Your size, favorite shops, bag and address stay on this phone. Your size and favorite shops go with each search so flux can check stock and look there first. Your address goes to a store only if you turn that on and tap Check out. To keep daily limits fair, flux keeps a scrambled code made from your internet address, and clears old ones.'],
      ['How flux makes money', 'Today it makes none. Later, a store may pay flux a small commission when you buy through a link. If that starts, flux will say so next to those links.'],
      ['Mistakes', 'AI gets things wrong. Matches are similar items unless you confirm them yourself, so check the photos, price and size at the store. Store names and logos belong to their owners, and flux is not run by them.']];
    return top('How flux works', me.ready ? 'me' : 'home') + `${s.map(([h, t]) => `<h2>${h}</h2><p>${t}</p>`).join('')}`;
  },
};

const ST = { sure: 'In stock for sure', maybe: 'Might be in stock', check: 'Check the store', out: 'Sold out' };
// Where this price sits among the matches we found.
function worth(i, all) {
  const p = all.filter((x) => x.price && x.stock !== 'out').map((x) => x.price).sort((a, b) => a - b); if (!i.price || p.length < 4 || p[0] === p.at(-1)) return '';
  const at = (i.price - p[0]) / (p.at(-1) - p[0]), under = p.filter((x) => x > i.price).length;
  return `<div class="worth"><b>${under ? `Costs less than ${under} of the ${p.length - 1} other matches` : 'The highest price here'}</b><div><i style="left:${Math.round(Math.min(1, Math.max(0, at)) * 100)}%"></i></div><p><span>${money(p[0])}</span><span>${money(p.at(-1))}</span></p></div>`;
}
const inBag = (i) => me.bag.some((b) => b.url === i.url);
const tabName = (t) => (t.person && run.tabs.some((x) => x !== t && x.name.toLowerCase() === t.name.toLowerCase()) ? `${t.name}, ${t.person}` : t.name);
const seenItems = new Map(); // what the page is showing, so a tap can find it again
const price = (i) => (i.asof ? `${money(i.price)} <span class="mu">${i.asof === 'Today' ? 'earlier today' : 'on ' + i.asof}</span>` : i.was ? `<span class="now">${money(i.price)}</span> <s>${money(i.was)}</s>` : money(i.price));
function tile(i, tag = '') {
  seenItems.set(i.url, i); const on = inBag(i);
  return `<article class="item">${tag ? `<span class="tag">${tag}</span>` : ''}<button class="add" data-save="${esc(i.url)}" aria-pressed="${on}" aria-label="${on ? 'In your bag' : 'Add to bag'}, ${esc(i.title)}"><span>${on ? I.tick : I.bag}</span></button><button class="go" data-open="${esc(i.url)}"><img src="${pic(i.image, 500)}" alt="" loading="lazy"><b class="sh">${esc(i.shop)}</b><span class="ti">${esc(i.title)}</span><span class="pr">${price(i)}</span>${i.stock ? `<span class="st ${i.stock}">${ST[i.stock]}</span>` : ''}</button></article>`;
}
function sheet(i, all = []) {
  const when = i.checked ? ` Checked at ${new Date(i.checked).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '', old = me.seen[i.url], moved = old && i.price && old.p !== i.price ? ` You saw it at ${money(old.p)} on ${esc(old.d)}.` : '';
  pop('', `<div class="pd"><img class="full" src="${pic(i.image, 1000)}" alt=""><b>${esc(i.shop)}</b><h2>${esc(i.title)}</h2><p class="p">${price(i)}</p>${i.like >= 7 ? `<p>${i.like >= 9 ? 'Looks almost the same as yours.' : 'A close look-alike.'}</p>` : ''}
  ${i.stock ? `<span class="st ${i.stock}">${ST[i.stock]}</span><p class="note mu">${esc(i.note)}.${when}</p>` : '<p class="note mu">Check your size at the store.</p>'}${worth(i, all)}${i.sale ? `<div class="sale"><b>${esc(i.sale.title)}</b>${esc(i.sale.why)}${moved}</div>` : ''}
  <div class="two"><button class="btn sec" data-save="${esc(i.url)}">${inBag(i) ? 'See my bag' : 'Add to bag'}</button><a class="btn pri" target="_blank" rel="noopener noreferrer" href="${link(i.url)}">Open in store</a></div></div>`, '');
}
// TikTok Shop and Shein have no free search for apps, so these open their own search with the words filled in.
function elsewhere(q) {
  q = q || '';
  const w = encodeURIComponent(`${me.gender === 'men' && !/\bmen/i.test(q) ? 'men ' : ''}${q}`.slice(0, 90)), out = (n, u) => `<a class="btn sec" target="_blank" rel="noopener noreferrer" href="${u}">${n}</a>`;
  return `<h2>Look on your other favorites</h2><div class="two">${out('TikTok Shop', `https://www.tiktok.com/search?q=${w}`)}${out('Shein', `https://us.shein.com/pdsearch/${w}/`)}</div><p class="note mu">These open their own search. On TikTok, tap the Shop tab.</p>`;
}
function results(t) {
  const { results: r, best: b } = t.data; const busy = t.more ? `<p class="more" role="status"><i></i>Still checking ${t.more}</p>` : t.checking ? '<p class="more" role="status"><i></i>Checking today\'s prices</p>' : '', extra = t.pending?.length ? `<button class="btn pri newer" data-do="fresher">Show ${t.pending.length} new ${t.pending.length === 1 ? 'match' : 'matches'}</button>` : '';
  if (!r.length && (t.more || t.pending)) return extra || load('Checking more shops', `Nothing yet from the first ones. Now ${t.more}.`);
  if (!r.length) return err('No shop had a good match for this piece. Try describing it.', 'search', 'No close match') + elsewhere(t.short || t.query);
  const names = [['closest', 'Closest'], ['cheapest', 'Cheapest'], ['priciest', 'Most expensive'], ['other', 'Another option']], shown = new Map();
  for (const [k, n] of names) if (b[k]) shown.set(b[k], shown.has(b[k]) ? `${shown.get(b[k])} and ${n.toLowerCase()}` : n);
  const near = (r[0].like ?? 9) < 6, sort = t.sort || 'best', ok = r.filter((i) => i.stock !== 'out'), first = [...shown.keys()];
  const list = sort === 'low' ? ok.filter((i) => i.price).sort((x, y) => x.price - y.price) : sort === 'size' ? ok.filter((i) => i.stock === 'sure') : sort === 'sale' ? ok.filter((i) => i.was) : [...first.map((u) => r.find((i) => i.url === u)), ...r.filter((i) => !shown.has(i.url)).sort((x, y) => (x.stock === 'out') - (y.stock === 'out'))];
  return `<div class="want">${t.thumb ? `<img src="${t.thumb}" alt="Your photo">` : ''}<div><b>${esc(t.name)}</b><span class="mu">${r.length} matches. ${near ? 'None look very close. Try a clearer photo or describe it.' : 'Similar items, so check the photos.'}</span></div></div>${busy}${extra}
  <div class="chips scroll" role="group" aria-label="Sort">${[['best', 'Best match'], ['low', 'Lowest price'], ['size', 'In my size'], ['sale', 'On sale']].map(([k, n]) => `<button class="chip" data-sort="${k}" aria-pressed="${sort === k}">${n}</button>`).join('')}</div>
  ${list.length ? `<div class="grid2" style="margin-top:2px">${list.map((i) => tile(i, shown.get(i.url) || '')).join('')}</div>` : `<p>${sort === 'size' ? 'None of these showed your size in stock for sure.' : 'None of these are on sale right now.'}</p>`}${elsewhere(t.short || t.query)}${deepOn && t.data.wide === false && !t.more && t.widened ? '<p class="note mu">The wider searches are used up for now, so these come from the free search only.</p>' : ''}`;
}
// Shopify stores have a public link that opens a cart with the right size already in it.
const buyable = (i) => !i.gone && i.stock !== 'out';
// Things with a known size go in one cart. The rest open one by one, so nothing is left behind.
function buyRow(s, l) {
  const ok = l.filter(buyable), cart = ok.filter((i) => i.variant), rest = ok.filter((i) => !i.variant), a = (href, t, k) => `<a class="btn ${k}" target="_blank" rel="noopener noreferrer" href="${href}">${t}</a>`;
  return `<div class="stack">${cart.length ? a(checkout(cart), `Check out ${cart.length > 1 ? cart.length + ' items ' : ''}at ${esc(s)}`, 'pri') : ''}${rest.map((i) => a(link(i.url), rest.length + cart.length > 1 ? `Pick size for ${esc(i.title.slice(0, 24))}` : `Pick your size at ${esc(s)}`, 'sec')).join('')}</div>`;
}
function checkout(list) {
  const u = new URL(`/cart/${list.map((i) => i.variant + ':1').join(',')}`, link(list[0].url)), a = me.address;
  if (a.fill) for (const [k, v] of Object.entries(a)) if (v && k !== 'fill') u.searchParams.set(k === 'email' ? 'checkout[email]' : `checkout[shipping_address][${k}]`, v);
  return esc(u.href);
}

function grid() {
  const g = $('#grid'); if (!g) return;
  const q = ($('#q')?.value || '').trim(), all = shopsFor(), l = all.filter((s) => bare(s.n).includes(bare(q))), by = new Map();
  for (const s of l) { const f = plain(s.n)[0], k = /[a-z]/i.test(f) ? f.toUpperCase() : '#'; by.set(k, [...(by.get(k) || []), s]); }
  g.innerHTML = [...by].map(([k, v]) => `<section id="az-${k === '#' ? 'num' : k}"><h2>${k}</h2>${v.map(storeRow).join('')}</section>`).join('') + (q ? '' : `<div class="rail" aria-label="Jump to a letter">${[...by.keys()].map((k) => `<button data-az="${k === '#' ? 'num' : k}">${k}</button>`).join('')}</div>`);
  $('#count').textContent = q ? l.length ? `${l.length} found` : 'No store with that name yet. Check the spelling.' : `${all.length} stores, ${follows()} followed`;
}
const CATS = { 'For you': null, 'On sale': (i) => i.was, 'Coats and jackets': /coat|jacket|outerwear/i, Sweaters: /sweater|cardigan|knit|sweatshirt/i, Tops: /top|shirt|tee|bodysuit/i, Dresses: /dress|romper/i, Bottoms: /jean|pant|denim|skirt|\bshorts?\b(?! sleeve)|skort/i, Shoes: /shoe|boot|heel|sandal|sneaker/i, Bags: /bag/i };
const inCat = (c) => { const f = CATS[c]; return (feedItems || []).filter((i) => (typeof f === 'function' ? f(i) : f.test(i.type) && !(c === 'Tops' && CATS.Sweaters.test(i.type)))); };
const slugOf = (c) => c.toLowerCase().replace(/ /g, '-');
let cat = 'For you';
let feedFor, feedItems, heroPic;
async function fresh() {
  if (feedFor !== me.gender) { feedFor = me.gender; feedItems = null; const g = me.gender; let r = {}; try { r = await api('feed?for=' + g); } catch { feedFor = null; /* try again on the next visit */ } if (g !== me.gender) return; feedItems = r.items || []; heroPic = r.hero; }
  const el = $('#fresh'); if (!el || !feedItems) return;
  const none = '<p style="padding:24px 0">New things are not loading right now. You can still search with a photo or describe it.</p><button class="btn sec" data-do="feed">Try again</button>';
  if (feedItems.length) for (const b of document.querySelectorAll('.line [data-cat]')) b.hidden = b.dataset.cat !== 'For you' && b.dataset.cat !== cat && !inCat(b.dataset.cat).length;
  $('.line [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (cat !== 'For you') { const l = inCat(cat); el.innerHTML = l.length ? `<p class="note mu" style="margin-top:14px">${l.length} items</p><div class="grid2">${l.map((i) => tile(i)).join('')}</div>` : feedItems.length ? '<p style="padding:24px 0">Nothing here today. Try another tab.</p>' : none; return; }
  const big = heroPic || feedItems.find((i) => i.image && /coat|jacket|sweater/i.test(i.type))?.image;
  if (big && !$('#hero img')) $('#hero')?.insertAdjacentHTML('afterbegin', `<img src="${pic(big, 1000)}" alt="">`);
  const row = (c, l) => (l.length > 2 ? `<div class="hd"><h2>${c}</h2>${CATS[c] ? `<button class="tx" data-cat="${c}">See all</button>` : ''}</div><div class="shelf">${l.slice(0, 12).map((i) => tile(i)).join('')}</div>` : '');
  const my = shopsFor().filter((s) => me.shops.includes(s.n)), one = new Set(), mix = feedItems.filter((i) => !i.was && (one.has(i.shop) ? false : one.add(i.shop))), rest = feedItems.filter((i) => !i.was && !mix.includes(i));
  el.innerHTML = `<div class="hd"><h2>${my.length ? 'Your stores' : 'Stores'}</h2><a class="tx" href="#shops">${my.length ? 'All stores' : 'Follow some'}</a></div>${my.length ? `<div class="mine-s">${my.map((s) => `<a href="https://${s.d}" target="_blank" rel="noopener noreferrer"><span class="ava">${badge(s)}</span>${esc(s.n)}</a>`).join('')}</div>` : ''}` + (feedItems.length ? row('Just in', [...mix, ...rest]) + Object.keys(CATS).slice(1).map((c) => row(c, inCat(c))).join('') : none) + '<p class="note mu" style="margin-top:26px">When you search with a photo, it goes to an AI and a shop search. flux deletes its copy after. <a href="#about">How flux works</a></p>';
}

function draw() {
  document.title = ({ shops: 'Stores', photo: 'Your photo', results: 'Matches', chat: 'Chat', bag: 'Bag', me: 'You', history: 'History', about: 'How flux works' })[location.hash.slice(1)]?.concat(' - flux') ?? 'flux';
  const [q, slug] = (location.hash.slice(1) || 'home').replace('describe', 'chat').split('/'), p = me.ready && q === 'setup' ? 'home' : q === 'shops' && !me.ready && !(me.gender && me.size) ? 'setup' : q, name = !me.ready && !['setup', 'shops', 'about'].includes(p) ? 'setup' : pages[p] ? p : 'home';
  if (name === 'setup' && q === 'shops') return location.replace('#setup');
  if (name === 'home') cat = Object.keys(CATS).find((c) => slugOf(c) === slug) || 'For you';
  app.className = ''; app.innerHTML = pages[name]();
  const t = $('#tabs'); t.hidden = !me.ready;
  t.innerHTML = [['home', 'Home', I.home], ['shops', 'Stores', I.shop], ['', 'Find', I.cam], ['chat', 'Chat', I.chat], ['history', 'History', I.clock]].map(([h, n, i]) => (h ? `<a href="#${h}" ${h === name ? 'aria-current="page"' : ''}>${i}${n}</a>` : `<button data-do="open"><span>${i}</span>${n}</button>`)).join('');
  grid(); if (name === 'home') fresh().then(() => { if (me.ready && $('#fresh')) dealPop(); });
}
// Back returns to the same spot. A new page starts at the top.
history.scrollRestoration = 'manual';
const spots = new Map(); let page = history.state?.n || Date.now(); history.replaceState({ n: page }, '');
addEventListener('scroll', () => { if (!$('dialog')) spots.set(page, scrollY); }, { passive: true });
addEventListener('popstate', () => { if (!history.state?.pop) $('dialog')?.close(); });
addEventListener('hashchange', async () => {
  $('dialog')?.close(); const y = spots.get(history.state?.n) || 0; page = history.state?.n || Date.now(); if (!history.state?.n) history.replaceState({ n: page }, '');
  clearTimeout(toastT); $('#toast').classList.remove('on'); draw(); scrollTo(0, y); app.focus({ preventScroll: true }); viewed(); if (y) { const p = page; await fresh(); if (page === p) scrollTo(0, y); }
});
const redraw = (page) => { if ((location.hash.slice(1) || 'home') === page) draw(); };

async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = u; await im.decode();
    const k = Math.min(1, Math.max(2400 / Math.max(im.naturalWidth, im.naturalHeight), Math.min(700 / im.naturalWidth, 5000 / im.naturalHeight))), c = document.createElement('canvas');
    c.width = im.naturalWidth * k; c.height = im.naturalHeight * k; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(u); }
}
const ALL = [0, 0, 1, 1];
function cut(c, b, max, flip) {
  const p = 0.03, x = Math.max(0, b[0] - p) * c.width, y = Math.max(0, b[1] - p) * c.height, w = Math.min(1, b[2] + p) * c.width - x, h = Math.min(1, b[3] + p) * c.height - y, k = Math.min(max / Math.max(w, h), 2);
  const o = document.createElement('canvas'); o.width = Math.max(1, w * k); o.height = Math.max(1, h * k); const g = o.getContext('2d'); if (flip) { g.translate(o.width, 0); g.scale(-1, 1); } g.drawImage(c, x, y, w, h, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', 0.85);
}
async function read(file) {
  let c; try { c = await shrink(file); } catch { return toast('That file could not be opened. Try a JPG or PNG.'); }
  look = { id: crypto.randomUUID?.() ?? String(Date.now()), at: Date.now(), canvas: c, image: cut(c, ALL, Math.max(1280, Math.min(4000, 700 * c.height / c.width))) }; run = null; go('photo'); await split();
}
async function split() {
  const l = look; l.error = null; redraw('photo');
  try { const { items } = await api('find-all', { image: l.image }); l.items = items.map((i) => ({ ...i, name: i.name.charAt(0).toUpperCase() + i.name.slice(1), thumb: cut(l.canvas, i.box || ALL, 160) })); l.picked = new Set(l.items.map((_, k) => k)); keep({ id: l.id }, l); } catch (e) { l.error = e.message; }
  if (look === l) redraw('photo');
}
// Searches. Free matches show first. The slower shops are added when they answer.
const owner = new Map(); // which search a piece belongs to
const favs = () => STORES.filter((s) => me.shops.includes(s.n)).map(({ n, d }) => ({ n, d }));
const ask = (t, pass) => api('search', { pass, query: t.query, short: t.short, alt: t.alt, name: t.name, look: pass === 'free' && !!t.crop && !t.looked, image: t.crop, flip: pass === 'free' && !t.looked ? t.flip : undefined, max: t.max, shops: favs(), size: me.size, gender: me.gender });
const join = (a, b) => { const have = new Set(a.map((i) => i.url)); return byLook([...a, ...b.filter((i) => !have.has(i.url))]); };
const showsNow = (t) => (location.hash === '#results' ? run?.tabs[run.at] === t : location.hash === '#chat' && chat.turns.at(-1)?.tab === t);
const awake = () => new Promise((ok) => { if (!document.hidden) return setTimeout(ok, 800); const f = () => { if (!document.hidden) { removeEventListener('visibilitychange', f); setTimeout(ok, 800); } }; addEventListener('visibilitychange', f); });
function note(t, list) {
  const d = new Date().toLocaleDateString([], { month: 'short', day: 'numeric' });
  for (const i of list) if (i.price && !me.seen[i.url]) me.seen[i.url] = { p: i.price, d };
  me.seen = Object.fromEntries(Object.entries(me.seen).slice(-300)); save(); t.when = Date.now(); keep(owner.get(t));
}
async function find(t, again = 0) {
  if ((t.state === 'busy' || t.state === 'done') && !again) return; t.state = 'busy'; redraw('results');
  try {
    const d = await ask(t, 'free'); t.looked = true; t.query = d.query || t.query; t.short = d.short; t.alt = d.alt; t.flip = undefined;
    t.data = d; t.state = 'done'; t.widened = false; note(t, d.results);
  } catch (e) {
    // A locked phone drops the connection. Try again when the page is back.
    if (e.net && again < 2) { await awake(); return find(t, again + 1); }
    t.state = 'bad'; t.error = e.message;
  }
  if (location.hash === '#results' && run?.tabs.includes(t)) redraw('results');
}
function showNew(t) { if (!t.pending) return; const l = join(t.data.results, t.pending); t.data = { ...t.data, results: l, best: pickBest(l) }; t.pending = null; note(t, l); }
function arrive(t, d) {
  const have = new Set([...t.data.results, ...(t.pending || [])].map((i) => i.url)), fresh = d.results.filter((i) => !have.has(i.url));
  if (!fresh.length) return; t.pending = [...(t.pending || []), ...fresh];
  // Do not move things under a finger. If the page is scrolled, a button offers the new ones.
  if (!(showsNow(t) && scrollY > 160) && !$('dialog')) showNew(t);
}
// Costs a little each time, so it runs only for a piece that is on the screen.
async function widen(t) {
  if (!deepOn || !t || t.state !== 'done' || t.widened || t.more) return; t.widened = true; t.more = 'Google, TikTok Shop, Shein and Amazon'; const show = () => (showsNow(t) ? (location.hash === '#chat' ? chatLook(true) : quiet()) : 0); show();
  // Both run at once, and each one adds its matches as soon as it has them.
  const left = new Set(['Google, TikTok Shop, Shein and Amazon']), end = (w) => { left.delete(w); t.more = [...left].join(' and '); show(); };
  const named = async (w) => { left.add(w); t.more = 'TikTok Shop, Shein, Amazon and ' + w; show(); try { arrive(t, await ask(t, 'stores')); } catch { /* keep what we have */ } end(w); };
  const wide = async () => { try { arrive(t, await ask(t, 'wide')); t.data.wide = true; } catch (e) { t.data.wide = false; if (e.net) t.widened = false; } end('Google, TikTok Shop, Shein and Amazon'); };
  await Promise.all([wide(), ...(t.crop && !t.data.results.some((i) => i.like >= 9) ? [named(me.shops.length ? 'your favorite stores' : 'more stores')] : [])]);
  t.more = ''; note(t, []); show();
}
const quiet = () => { const y = scrollY; if ($('dialog')) return; redraw('results'); scrollTo(0, y); };
const viewed = () => { const t = location.hash === '#results' && run?.tabs[run.at]; if (!t) return; if (t.state === 'wait') find(t).then(() => widen(t)); else { freshen(t); widen(t); } };

// Past searches
const when = (ms) => { const d = new Date(ms), n = new Date(), y = new Date(n - 864e5); return d.toDateString() === n.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); };
const nameOf = (r) => (r.kind === 'chat' ? r.tabs[0].name : (r.tabs?.length ? r.tabs : r.items).map((x) => x.name).join(', ') || 'Your photo');
const sayCount = (r) => { const n = (r.tabs || []).reduce((a, t) => a + (t.data?.results.length || 0), 0); return n ? `${n} ${n === 1 ? 'match' : 'matches'}` : 'Not searched yet'; };
const cover = (r) => { const u = r.image || r.tabs?.[0]?.data?.results?.[0]?.image; return `<img src="${r.image ? r.image : link(u)}" alt="">`; };
const recent = () => (saved?.length ? `<div class="hd"><h2>Your searches</h2><a class="tx" href="#history">See all</a></div><div class="shelf">${saved.slice(0, 10).map((r) => `<button class="past" data-old="${r.id}">${cover(r)}<b>${esc(nameOf(r))}</b><span class="mu">${when(r.at)}</span></button>`).join('')}</div>` : '');
async function loadSaved() { saved = await past.all(); redraw('history'); const r = $('#recent'); if (r) r.innerHTML = recent(); }
let warned;
async function keep(r, l = look) {
  if (!r?.id) return; const old = saved?.find((x) => x.id === r.id), pic = l?.id === r.id ? l : null;
  const rec = { id: r.id, at: old?.at ?? pic?.at ?? Date.now(), kind: r.kind || 'photo', image: pic?.image ?? old?.image, items: pic?.items ?? old?.items ?? [], picked: pic?.picked ? [...pic.picked] : old?.picked ?? [], open: r.at || 0,
    tabs: (r.tabs || []).map(({ k, name, person, query, short, alt, crop, thumb, max, looked, widened, state, data, when: w, pending }) => ({ k, name, person, query, short, alt, crop, thumb, max, looked, widened, state: state === 'done' ? 'done' : 'wait', data: data && (pending ? { ...data, results: join(data.results, pending) } : data), when: w })) };
  saved = [rec, ...(saved || await past.all()).filter((x) => x.id !== r.id)].sort((a, b) => b.at - a.at).slice(0, 40);
  if (!(await past.put(rec)) && !warned) { warned = true; toast('This browser will not keep your history after you close it.'); }
  navigator.storage?.persist?.().catch(() => {});
}
async function reopen(id, to) {
  const r = saved?.find((x) => x.id === id) ?? await past.get(id); if (!r) return toast('That search is gone.');
  if (run?.id !== r.id) { run = { id: r.id, kind: r.kind, at: Math.min(r.open || 0, Math.max(0, r.tabs.length - 1)), tabs: r.tabs.map((t) => ({ ...t, data: t.data && { ...t.data, best: pickBest(t.data.results) } })) }; run.tabs.forEach((t) => owner.set(t, run)); }
  if (r.kind !== 'chat' && look?.id !== r.id) {
    const im = new Image(), c = document.createElement('canvas'); im.src = r.image; try { await im.decode(); } catch { /* the matches still open */ }
    c.width = im.naturalWidth || 1; c.height = im.naturalHeight || 1; c.getContext('2d').drawImage(im, 0, 0);
    look = { id: r.id, at: r.at, canvas: c, image: r.image, items: r.items, picked: new Set(r.picked) };
  }
  go(to || (r.tabs.length ? 'results' : 'photo'));
}
// The phone may have closed the page. Pick up the newest search again.
function comeBack(page) {
  past.all().then((l) => { saved = l; const r = l.find((x) => (page === 'photo' ? x.kind !== 'chat' : x.tabs.length)); if (r && location.hash === '#' + page) reopen(r.id, page).then(viewed); else if (!r) location.replace('#home'); });
  return top(page === 'photo' ? 'Your photo' : 'Matches') + load('Opening your last search');
}
async function forget(id) {
  if (!confirm('Delete this search from your phone?')) return;
  saved = saved.filter((r) => r.id !== id); if (run?.id === id) run = null; if (look?.id === id) look = null; await past.drop(id); draw();
}
// Old prices can be wrong, so ask the stores again before showing them as today's.
async function freshen(t) {
  if (t.state !== 'done' || t.checking || Date.now() - (t.when || 0) < 6e5) return; t.checking = true;
  const from = when(t.when || 0), l = t.data.results, ask = l.filter((i) => i.price && /\/products\//.test(i.url)).slice(0, 20), got = new Map(); quiet();
  try { if (ask.length) for (const n of (await api('watch', { items: ask.map((i) => ({ url: i.url, price: i.price, size: me.size })) })).items) got.set(n.url, n); } catch { /* say when the price is from */ }
  t.data.results = l.filter((i) => !got.get(i.url)?.gone).map((i) => { const n = got.get(i.url); return n?.live ? { ...i, price: n.price, was: n.was, stock: n.stock, variant: n.variant, checked: n.checked, asof: '' } : { ...i, asof: i.asof || from }; });
  t.data.best = pickBest(t.data.results); t.checking = false; note(t, []); quiet();
}
async function missed(want, form) {
  if (want.length < 2) return toast('Type the piece, like white jeans.');
  const l = look, b = form.querySelector('button'); b.disabled = true; b.textContent = 'Looking';
  let i; try { i = (await api('find-all', { image: l.image, want })).items[0]; } catch (e) { b.disabled = false; b.textContent = 'Add'; return toast(e.message); }
  const name = want.charAt(0).toUpperCase() + want.slice(1);
  // Not seen in the photo: still search, with their words only.
  l.items.push(i ? { ...i, name, thumb: cut(l.canvas, i.box || ALL, 160) } : { name, query: want, words: true, person: 'We search your words', thumb: l.image }); l.picked.add(l.items.length - 1); keep(run?.id === l.id ? run : { id: l.id }, l);
  if (look === l) redraw('photo'); toast(i ? `Found it. ${name} is on your list.` : 'We could not see it, so we will search your words.');
}
// Keep the chat if the phone reloads the page.
const holdChat = () => { try { sessionStorage.setItem('chat', JSON.stringify({ ...chat, busy: '', turns: chat.turns.map((t) => (t.tab ? { ...t, tab: { ...t.tab, more: '', id: owner.get(t.tab)?.id } } : t)) })); } catch { /* it is only a convenience */ } };
try { const c = JSON.parse(sessionStorage.getItem('chat')); if (c?.turns) { const tabs = new Map(); for (const t of c.turns) if (t.tab) { const k = t.tab.id; if (!tabs.has(k)) { tabs.set(k, t.tab); owner.set(t.tab, { id: k, kind: 'chat', at: 0, tabs: [t.tab] }); } t.tab = tabs.get(k); } chat = c; } } catch { /* start fresh */ }
const chatLook = (still) => { holdChat(); const y = scrollY; redraw('chat'); if (still) return scrollTo(0, y); if ((location.hash.slice(1)) === 'chat') { const l = document.querySelectorAll('.talk>*'); l[l.length - 1]?.scrollIntoView({ block: chat.turns.at(-1)?.tab ? 'start' : 'end' }); } };
async function say(text, answers = []) {
  const c = chat; if (c.busy) { toast('Still looking. Send that again in a moment.'); return false; }
  const open = c.turns.at(-1);
  // A typed reply to open questions is an answer, not a new search.
  if (!answers.length && open?.questions) { answers = [...open.questions.map((q, k) => ({ q: q.q, a: open.answers[k] || '' })).filter((x) => x.a).slice(0, 3), { q: 'They also said', a: text }]; c.turns.push({ me: text }); }
  else if (!answers.length) { c.turns.push({ me: text }); if (!c.before) c.text = text; }
  c.busy = 'Thinking'; if (location.hash !== '#chat') location.hash = 'chat'; chatLook();
  try {
    const r = await api('describe', { text: answers.length ? c.text : text, answers, before: answers.length ? '' : c.before });
    if (chat !== c) return;
    if (r.questions.length) { c.turns.push({ text: r.summary, questions: r.questions, answers: [] }); c.busy = ''; return chatLook(); }
    c.before = r.summary; c.busy = 'Looking through shops'; chatLook();
    const t = { name: r.summary, query: r.query, max: r.max, state: 'wait' }, mine = { id: crypto.randomUUID?.() ?? String(Date.now()), kind: 'chat', at: 0, tabs: [t] }; owner.set(t, mine); await find(t); if (chat !== c) return;
    c.turns.push(t.state === 'bad' ? { text: t.error, retry: [text, answers] } : { text: r.summary, tab: t, show: 'best' });
  } catch (e) { if (chat === c) c.turns.push({ text: e.message, retry: [text, answers] }); }
  c.busy = ''; chatLook(); if (c.turns.at(-1)?.tab) widen(c.turns.at(-1).tab);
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
  if (t.retry && last && !LIMIT.test(t.text)) more = '<button class="btn sec" data-do="retry">Try again</button>';
  if (t.tab && !t.tab.data.results.length) more = t.tab.more ? `<p class="more"><i></i>Still checking ${t.tab.more}</p>` : '<p>No shop had a good match. Try other words.</p>';
  else if (t.tab) {
    const l = narrow(t.tab, t.show), b = t.tab.data.best, name = (i) => (i.url === b.closest ? 'Closest' : i.url === b.cheapest ? 'Cheapest' : i.url === b.priciest ? 'Most expensive' : 'Another option');
    more = l.length ? `<div class="shelf">${l.map((i) => tile(i, t.show === 'best' ? name(i) : '')).join('')}</div>` : `<p>${t.show === 'size' ? 'None of these showed your size in stock for sure.' : 'Nothing cheaper in these matches.'}</p>`;
    if (last) more += `<div class="chips"><button class="chip" data-show="cheap">Cheaper</button><button class="chip" data-show="size">In my size</button>${['Different color', 'More casual', 'Dressier'].map((x) => `<button class="chip" data-say="${x}">${x}</button>`).join('')}</div>`;
    more += `<button class="btn sec" data-see="${n}" style="margin-top:12px">Compare all ${t.tab.data.results.length}</button>`;
  }
  return `<div class="fx"><p>${esc(t.text)}</p>${more}</div>`;
}
const box = (hint = 'Describe it, or add a photo') => `<form class="ask"><textarea name="say" rows="1" maxlength="400" placeholder="${esc(hint)}" aria-label="Tell flux what you want">${esc(chat.draft || '')}</textarea><button type="button" data-do="photo" aria-label="Add a photo">${I.pic}</button><button class="send" aria-label="Send">${icon('<path d="M12 19V5M6 11l6-6 6 6"/>')}</button></form>`;

const acts = {
  photo: () => { $('dialog')?.close(); $('#file').click(); }, snap: () => { $('dialog')?.close(); $('#snap').click(); },
  open: () => pop('Find an outfit', '<div class="stack">', `<button class="btn pri" data-do="snap">${I.cam}Take picture</button><button class="btn sec" data-do="photo">${I.pic}Use a screenshot</button><a class="btn sec" href="#chat">${I.pen}Describe it</a></div>`), again: split,
  setup2: () => (me.gender && me.size ? go('shops') : toast('Pick who you shop for and your size.')),
  ready: () => { if (!me.gender || !me.size) return location.replace('#setup'); me.ready = true; me.dealDay = new Date().toDateString(); save(); location.replace('#home'); }, feed: () => { feedFor = null; draw(); },
  all: () => { look.picked = look.picked.size === look.items.length ? new Set() : new Set(look.items.map((_, k) => k)); draw(); },
  async find() {
    // Pieces that were searched before keep their matches.
    const had = run?.id === look.id ? run.tabs : [], r = { id: look.id, kind: 'photo', at: 0, tabs: [...look.picked].sort((a, b) => a - b).map((k) => had.find((t) => t.k === k) ?? (({ name, query, box, thumb, words, person }) => ({ k, name, query, person, thumb, state: 'wait', ...(!words && { crop: cut(look.canvas, box || ALL, 900), flip: cut(look.canvas, box || ALL, 700, true) }) }))(look.items[k])) };
    run = r; r.tabs.forEach((t) => owner.set(t, r)); keep(r); go('results');
    const q = r.tabs.filter((t) => t.state !== 'done'), work = async () => { while (q.length) { const t = q.shift(); await find(t); if (showsNow(t)) widen(t); if (/free searches/.test(t.error || '')) q.splice(0).forEach((x) => { x.state = 'bad'; x.error = t.error; }); } };
    if (showsNow(r.tabs[0])) widen(r.tabs[0]);
    await Promise.all([work(), work(), work()]);
  },
  search: () => { const t = run.tabs[run.at]; if (t.state === 'done') t.state = 'wait'; return find(t).then(() => widen(t)); }, 
  fresher: () => { const t = run.tabs[run.at]; showNew(t); draw(); scrollTo(0, 0); },
  retry: () => { const [text, answers] = chat.turns.pop().retry; if (!answers.length) { chat.turns.pop(); say(text); } else say(text, answers); },
  newchat: () => { chat = freshChat(); holdChat(); draw(); },
  answers: () => { const t = chat.turns.at(-1); say('', t.questions.map((q, k) => ({ q: q.q, a: t.answers[k] || 'No preference' }))); },
  copy: async () => { const a = me.address; try { await navigator.clipboard.writeText([`${a.first_name || ''} ${a.last_name || ''}`.trim(), a.address1, a.address2, `${a.city || ''}, ${a.province || ''} ${a.zip}`].filter(Boolean).join('\n')); toast('Address copied.'); } catch { toast('Your browser did not allow copying.'); } },
  wipe: () => { if (confirm('Clear your size, shops, bag, address and past searches from this phone?')) { try { localStorage.removeItem(KEY); sessionStorage.clear(); } catch { /* nothing was kept */ } past.clear().finally(() => { location.hash = ''; location.reload(); }); } },
};
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (a?.closest('dialog')) { e.preventDefault(); $('dialog').close(); return go(a.hash.slice(1)); }
  if (a && a.hash === (location.hash || '#home')) scrollTo({ top: 0, behavior: 'smooth' });
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.do) acts[d.do]();
  else if (d.gender || d.size) { d.gender ? me.gender = d.gender : me.size = d.size; save(); if (location.hash === '#shops') { const q = $('#q')?.value || ''; draw(); if ($('#q')) { $('#q').value = q; grid(); } } else for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b); }
  else if (d.shop) { me.shops = me.shops.includes(d.shop) ? me.shops.filter((s) => s !== d.shop) : [...me.shops, d.shop]; save(); const on = me.shops.includes(d.shop); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Following' : 'Follow'; if (!$('#q')?.value) $('#count').textContent = `${shopsFor().length} stores, ${follows()} followed`; }
  else if (d.az) $('#az-' + d.az).scrollIntoView();
  else if (d.cat) go(d.cat === 'For you' ? 'home' : 'home/' + slugOf(d.cat));
  else if (d.sort) { run.tabs[run.at].sort = d.sort; const y = scrollY; draw(); scrollTo(0, y); }
  else if (d.open) { const i = seenItems.get(d.open), t = (location.hash === '#results' ? run?.tabs[run.at] : chat.turns.findLast((x) => x.tab)?.tab)?.data?.results || []; sheet(i, t.includes(i) ? t : []); }
  else if (d.pick) { const k = +d.pick; look.picked.has(k) ? look.picked.delete(k) : look.picked.add(k); draw(); }
  else if (d.tab) { run.at = +d.tab; draw(); $(`.line [aria-pressed=true]`)?.scrollIntoView({ inline: 'center', block: 'nearest' }); viewed(); }
  else if (d.old) reopen(d.old);
  else if (d.forget) forget(d.forget);
  else if (d.ans) { const a = chat.turns.at(-1).answers; a[d.ans] = a[d.ans] === d.c ? undefined : d.c; const y = scrollY; draw(); scrollTo(0, y); }
  else if (d.say) say(d.say);
  else if (d.show) { const t = chat.turns.findLast((x) => x.tab); chat.turns.push({ me: b.textContent }, { text: d.show === 'cheap' ? 'Here is what costs less than the closest match.' : 'Here is what has your size in stock for sure.', tab: t.tab, show: d.show }); chatLook(); }
  else if (d.see) { const t = chat.turns[d.see].tab; run = owner.get(t); go('results'); }
  else if (d.save) {
    const i = seenItems.get(d.save), big = !!b.closest('dialog');
    if (inBag(i)) { if (big) { $('dialog').close(); return go('bag'); } me.bag = me.bag.filter((x) => x.url !== i.url); } else me.bag.push({ title: i.title, shop: i.shop, url: i.url, image: i.image, price: i.price, variant: i.variant, size: me.size, stock: i.stock, live: i.stock ? !!i.live : undefined, history: i.live && i.price ? [[today(), i.price]] : [] });
    const on = inBag(i); save(); if (on) { me.watched = 0; watchBag(); } if (big) b.textContent = 'See my bag';
    for (const x of document.querySelectorAll('.add')) if (x.dataset.save === i.url) { x.setAttribute('aria-pressed', on); x.setAttribute('aria-label', `${on ? 'In your bag' : 'Add to bag'}, ${i.title}`); x.firstElementChild.innerHTML = on ? I.tick : I.bag; }
    const h = $('.top a[href="#bag"]'); if (h) h.outerHTML = bagBtn(); toast(on ? 'Added to your bag.' : 'Removed from your bag.');
  }
  else if (d.drop) { me.bag = me.bag.filter((x) => x.url !== d.drop); save(); draw(); }
});
document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('.rail')) return; e.preventDefault(); const t = e.touches[0], b = document.elementFromPoint(innerWidth - 12, t.clientY)?.closest('[data-az]'); if (b) $('#az-' + b.dataset.az)?.scrollIntoView(); }, { passive: false });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('textarea[name=say]')) { e.preventDefault(); e.target.form.requestSubmit(); } });
document.addEventListener('input', (e) => { if (e.target.matches('textarea[name=say]')) { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'; chat.draft = e.target.value; if (e.target.value.length >= 400) toast('That is the longest message. Shorten it a little.'); } if (e.target.id === 'q') grid(); });
document.addEventListener('submit', (e) => { if (e.target.method === 'dialog') return; e.preventDefault(); const f = new FormData(e.target);
  if (e.target.matches('[data-miss]')) return missed(String(f.get('piece')).trim(), e.target);
  if (e.target.matches('.ask,[data-look]')) { const t = String(f.get('say')).trim(); if (t.length < 2) return toast('Tell me a little more about it.'); if (e.target.matches('[data-look]') && !chat.busy) chat = freshChat(); chat.draft = ''; say(t); return; }
  if (String(f.get('zip')).trim() && !/^\d{5}(-\d{4})?$/.test(String(f.get('zip')).trim())) return toast('Check your ZIP code. It should be 5 numbers.');
  me.address = Object.fromEntries([...f].map(([k, v]) => [k, String(v).trim()])); if (save()) toast('Saved on this phone.'); });
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.src) e.target.style.visibility = 'hidden'; }, true);
for (const id of ['#file', '#snap']) $(id).addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) read(f); });
document.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f && me.ready) read(f); });
draw(); viewed(); loadSaved();
if (me.ready) watchBag();
addEventListener('visibilitychange', () => { if (!document.hidden && me.ready) watchBag(); });
api('status').then((r) => { deepOn = r.deep; viewed(); }).catch(() => {});
