// Lets the owner connect their Apify account with one Allow page (OAuth), so no key is ever copied by hand.
// The link needs CONNECT_KEY, works for one account, and the login never leaves the server.
const AUTH = 'https://console.apify.com/authorize/oauth', API = 'https://console-backend.apify.com/oauth/apps';
const page = (title, text, status = 200) => new Response(`<!doctype html><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>flux</title><body style="font:18px/1.5 system-ui;background:#f2ede6;color:#264a78;max-width:28rem;margin:20vh auto;padding:0 24px"><h1>${title}</h1><p>${text}</p><p><a href="/" style="color:inherit">Open flux</a></p>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' } });
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const sha = async (t) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const form = (o) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(o), signal: AbortSignal.timeout(15000) });

export async function startLogin(u, env, store) {
  if (!env.CONNECT_KEY || (await sha(u.searchParams.get('key') || '')) !== (await sha(env.CONNECT_KEY))) return page('Not found', 'This link does not work.', 404);
  if ((await store({ op: 'load', id: 'apify' })).data) return page('Already connected', 'The wider search is on.');
  const redirect = u.origin + '/api/connected';
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(15000), body: JSON.stringify({ client_name: 'flux', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'full_api_access' }) });
  const c = await r.json().catch(() => ({}));
  if (!r.ok || !c.client_id) { console.error('register', r.status, c.error); return page('That did not work', 'Apify did not answer. Please try the link again.', 502); }
  const verifier = rand(), state = rand();
  await store({ op: 'save', id: 'try', data: { state, verifier, redirect, client: c.client_id, secret: c.client_secret, until: Date.now() + 15 * 60e3 } });
  const to = new URL(AUTH);
  for (const [k, v] of Object.entries({ response_type: 'code', client_id: c.client_id, redirect_uri: redirect, scope: 'full_api_access', state, code_challenge: await sha(verifier), code_challenge_method: 'S256' })) to.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { location: to.href, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}

const keep = (d, old) => ({ ...old, access: d.access_token, refresh: d.refresh_token ?? old.refresh, until: d.expires_in ? Date.now() + d.expires_in * 1000 : null });
export async function finishLogin(u, store) {
  const { data: t } = await store({ op: 'load', id: 'try' });
  if (!t || t.until < Date.now() || !u.searchParams.get('state') || t.state !== u.searchParams.get('state')) return page('That link is old', 'Open the connect link again.', 400);
  await store({ op: 'load', id: 'try', keys: 'once' });
  if (!u.searchParams.get('code')) return page('Not connected', 'You did not allow it, so nothing changed.', 400);
  const r = await fetch(API + '/token', form({ grant_type: 'authorization_code', code: u.searchParams.get('code'), redirect_uri: t.redirect, client_id: t.client, code_verifier: t.verifier, ...(t.secret && { client_secret: t.secret }) }));
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) { console.error('token', r.status, d.error); return page('That did not work', 'Apify did not finish the login. Open the connect link again.', 502); }
  const me = await fetch('https://api.apify.com/v2/users/me', { headers: { authorization: `Bearer ${d.access_token}` }, signal: AbortSignal.timeout(15000) });
  if (!me.ok) { console.error('login check', me.status); return page('That did not work', `Apify let you in but would not let flux search (${me.status}). Tell Claude this number.`, 502); }
  await store({ op: 'save', id: 'apify', data: keep(d, { client: t.client, secret: t.secret }) });
  return page('You are connected', 'flux can now search by photo, plus TikTok Shop, Shein, Amazon and your favorite stores.');
}

// Gives back a login that still works. Runs inside the storage object, one call at a time.
export async function freshLogin(s) {
  const l = await s.get('login:apify'); if (!l) return null;
  if (!l.until || l.until > Date.now() + 120e3) return l.access;
  if (!l.refresh) { await s.delete('login:apify'); return null; } // so the connect link works again
  const r = await fetch(API + '/token', form({ grant_type: 'refresh_token', refresh_token: l.refresh, client_id: l.client, ...(l.secret && { client_secret: l.secret }) }));
  if (!r.ok) { console.error('refresh', r.status); if (r.status === 400 || r.status === 401) await s.delete('login:apify'); return null; }
  const n = keep(await r.json(), l); await s.put('login:apify', n); return n.access;
}
