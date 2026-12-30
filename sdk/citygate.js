// Citygate SDK for worlds · protocol 1 · no dependencies.
// Import it from Citygate (it then knows where Citygate lives) or copy it into your build and call configure().

const own = (() => {
  try {
    const url = new URL(import.meta.url);
    const local =['localhost', '127.0.0.1'].includes(url.hostname);
    return url.pathname.endsWith('/sdk/citygate.js') && (url.protocol === 'https:' || local) ? url.origin : null;
  } catch { return null; }
})();
let origin = own;
// Where the optional modules, like the trip controls, find Citygate too when they are bundled with a game.
const SHARED = Symbol.for('citygate.origin');
if (own) globalThis[SHARED] = own;
const SKEW = 60;

export function configure(options = {}) {
  if (options.origin) globalThis[SHARED] = origin = new URL(options.origin).origin;
  return {origin};
}

function base() {
  if (!origin) throw new Error('Citygate: call configure({origin}) first.');
  return origin;
}

const utf8 = new TextEncoder();
function toBase64url(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(text) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}

// The world the traveler last arrived from, kept for this tab so a "back" gate knows where to lead.
let activeWorld = '';
const cameKey = id => 'citygate-came-from:' + id;
const carryKey = id => 'citygate-carry:' + id;
// An embedded or locked-down page may have no storage. Then this copy lasts until the traveler leaves the page.
const memory = new Map();
function keep(key, value) {
  memory.delete(key);
  try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); }
  catch { memory.set(key, value); }
}
function kept(key) {
  if (memory.has(key)) return memory.get(key);
  try { return sessionStorage.getItem(key); } catch { return null; }
}
/** The id of the world this traveler arrived from, or null. */
export const cameFrom = (id = activeWorld) => preview ? null : kept(cameKey(id)) || null;

// What the traveler arrived with (name, avatar, items, language), kept for this tab. leave() sends it on unless
// the world passes its own values, so nothing is lost in a world that does not use some of it.
/** What the traveler arrived with: {name, avatar, items, lang}, each possibly undefined. */
export function carried(id = activeWorld) {
  if (preview) return preview.cargo || {};
  try { return JSON.parse(kept(carryKey(id)) || '{}'); } catch { return {}; }
}

// A sandbox is display data, never a pass. Keep the marker in the fragment
// across reloads and never save the test guest over the real traveler's state.
let preview = null;
function previewArrival(encoded, world) {
  preview = {world, invalid: true};
  try {
    if (encoded.length > 8192) return null;
    const fixture = JSON.parse(new TextDecoder().decode(fromBase64url(encoded)));
    const {nonce, expires, gate, cargo} = fixture;
    if (fixture.v !== 1 || fixture.iss !== base() || fixture.world !== world ||
      !/^[a-z0-9-]{1,40}$/.test(world || '') || !/^[a-z0-9-]{1,32}$/.test(gate || '') ||
      !/^[a-zA-Z0-9_-]{24}$/.test(nonce || '') || !Number.isSafeInteger(expires) || expires < Date.now() ||
      typeof cargo?.avatar !== 'string' || !Array.isArray(cargo.items)) return null;
    const items = cargo.items.map(item => ({...item, attested: false}));
    preview = {world, nonce, expires, cargo: {name: 'Mira', lang: 'de', avatar: cargo.avatar, items}};
    return {preview: true, aud: world, exp: Math.floor(expires / 1000), attested: false,
      from: {world: 'citygate', name: 'Citygate sandbox', gate: null}, to: {world, gate},
      traveler: {name: 'Mira', handle: null, account: false, lang: 'de'}, avatar: cargo.avatar, items};
  } catch { return null; }
}
function previewReturn(world, gate) {
  const target = new URL('/sandbox/', base());
  target.searchParams.set('world', preview?.world || world || '');
  if (!preview?.invalid && preview?.expires > Date.now() && world === preview.world) {
    target.hash = new URLSearchParams({result: preview.nonce, gate: gate || '', ready: preview.ready ? '1' : '0'}).toString();
  } else target.hash = 'expired=1';
  return target.href;
}
const inPreview = () => preview || new URLSearchParams(globalThis.location?.hash?.slice(1)).has('citygate_preview');

/**
 * The language to show this traveler, as a two-letter code. Their choice at Citygate comes first, then the
 * browser's languages. Pass the languages your world supports to get one of them (the first is the fallback).
 */
export function language(supported) {
  const wanted = [carried().lang, ...(globalThis.navigator?.languages || [globalThis.navigator?.language])]
    .filter(Boolean).map(code => String(code).toLowerCase().slice(0, 2));
  if (!supported?.length) return wanted[0] || null;
  const offered = supported.map(code => String(code).toLowerCase().slice(0, 2));
  return offered.find(code => wanted.includes(code)) ? wanted.find(code => offered.includes(code)) : offered[0];
}

/**
 * The URL that sends a traveler through a gate.
 * avatar follows the Citygate avatar standard, items the item standard: [{id, name, qty, kind, note}].
 */
export function jumpURL({world, gate, to, name, avatar, items, lang} = {}) {
  if (inPreview()) return previewReturn(world, gate);
  // Whatever the world does not set travels on as it arrived. Pass items: [] to send none.
  const had = carried(world);
  if (name === undefined) name = had.name;
  if (avatar === undefined) avatar = had.avatar;
  if (items === undefined) items = had.items;
  if (lang === undefined) lang = had.lang;
  const url = new URL('/jump', base());
  url.searchParams.set('from', world);
  if (gate) url.searchParams.set('gate', gate);
  if (to) url.searchParams.set('to', to);
  const back = cameFrom(world);
  if (back && back !== world) url.searchParams.set('back', back);
  const cargo = {};
  if (arrivalEvent?.world === world && arrivalEvent.ready) cargo.previousReceipt = arrivalEvent.receipt;
  if (name) cargo.name = name;
  if (avatar) cargo.avatar = typeof avatar === 'string' ? avatar : JSON.stringify(avatar);
  if (items?.length) cargo.items = items;
  if (lang) cargo.lang = lang;
  if (Object.keys(cargo).length) url.hash = `cargo=${toBase64url(utf8.encode(JSON.stringify(cargo)))}`;
  return url.href;
}

/** Sends the traveler through a gate. */
export function leave(options) {
  const url = jumpURL(options);
  window.location.assign(url);
  return url;
}

/** Decodes a pass without checking its signature. Fine for display, not for trust. */
export function readPass(token) {
  const [head, body, signature] = String(token || '').split('.');
  if (!head || !body || !signature) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(fromBase64url(head)));
    const claims = JSON.parse(new TextDecoder().decode(fromBase64url(body)));
    if (header.typ !== 'citygate-pass+jwt' || claims.cg !== 1) return null;
    return {token, header, ...claims};
  } catch { return null; }
}

/**
 * Reads the pass a traveler arrived with and removes it from the address bar.
 * Returns null for a normal visit, an expired pass or a pass meant for another world.
 */
export function arrival({world, href = globalThis.location?.href, clean = true} = {}) {
  if (world) activeWorld = world;
  if (!href) return null;
  const url = new URL(href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (fragment.has('citygate_preview')) return previewArrival(fragment.get('citygate_preview'), world);
  const token = fragment.get('citygate');
  if (!token) return null;
  if (clean && globalThis.history?.replaceState) {
    fragment.delete('citygate');
    url.hash = fragment.toString();
    history.replaceState(history.state, '', url.href.replace(/#$/, ''));
  }
  const pass = readPass(token);
  if (!pass) return null;
  if (origin && pass.iss !== origin) return null;
  if (world && pass.aud !== world) return null;
  if (pass.exp + SKEW < Date.now() / 1000) return null;
  activeWorld = world || pass.aud;
  preview = null;
  arrivalEvent = origin && typeof pass.receipt === 'string' && pass.receipt.length <= 4096
    ? {world:activeWorld, receipt:pass.receipt, ready:false, endpoint:new URL('/api/arrivals',origin)} : null;
  if (arrivalEvent) void acknowledge(arrivalEvent,'read');
  keep(cameKey(activeWorld), pass.from?.world && pass.from.world !== 'citygate' ? pass.from.world : null);
  keep(carryKey(activeWorld), JSON.stringify({
    name: pass.traveler?.name || undefined, avatar: pass.avatar || undefined,
    items: pass.items?.length ? pass.items : undefined, lang: pass.traveler?.lang || undefined,
  }));
  return pass;
}

// Optional telemetry is deliberately separate from pass verification and never blocks spawning.
// Start sending the read immediately. ready() is an explicit signal from the engine.
let arrivalEvent = null;
// The JSON goes out as text/plain so the browser asks no permission first (no CORS preflight). Azure Static Web Apps
// answers preflights itself, without the headers of the API, and the browser then drops the report.
async function acknowledge(event,stage) {
  try {
    const result = await fetch(event.endpoint, {method:'POST',mode:'cors',credentials:'omit',keepalive:true,
      referrerPolicy:'no-referrer',redirect:'error',headers:{'content-type':'text/plain'},
      body:JSON.stringify({receipt:event.receipt,stage})});
    return result.ok;
  } catch { return false; }
}

export async function ready() {
  if (preview) { preview.ready = true; return false; }
  const event = arrivalEvent;
  if (!event || event.world !== activeWorld) return false;
  if (event.ready) return true;
  event.sending ??= acknowledge(event,'ready').then(ok => {
    event.ready = ok;
    event.sending = null;
    return ok;
  });
  return event.sending;
}

// The newest previewGate call for each mesh. An older answer that arrives late is thrown away.
const asked = new WeakMap();

/**
 * Paint the approved public destination picture on a ring horizon or a textured flat mesh. Call it again after the gate
 * leads somewhere else. Without a picture the mesh goes back to what it showed before. Resolves to true once painted.
 */
export async function previewGate({world:id,gate,THREE,mesh}={}) {
  if (!id || !gate || !mesh?.material || !THREE?.TextureLoader) return false;
  const material = mesh.material;
  const key = id + '/' + gate;
  const ask = {};
  asked.set(mesh, ask);
  const latest = () => asked.get(mesh) === ask && mesh.material === material;
  const clear = () => { if (latest()) material.userData.citygateRemove?.(); return false; };
  // Another gate's picture never stays. The same gate keeps its own while Citygate cannot be asked.
  const unanswered = () => material.userData.citygatePicture === key ? false : clear();
  let image;
  try {
    const result = await fetch(new URL('/api/worlds/' + encodeURIComponent(id) + '/preview/' + encodeURIComponent(gate), base()),
      {mode:'cors',credentials:'omit',referrerPolicy:'no-referrer'});
    if (!result.ok) return result.status >= 500 || result.status === 429 ? unanswered() : clear();
    image = (await result.json()).preview;
  } catch { return unanswered(); }
  try { if (!image || new URL(image).protocol !== 'https:') return clear(); } catch { return clear(); }
  if (!latest()) return false;
  let disposed = false;
  const gone = () => { disposed = true; };
  material.addEventListener('dispose',gone);
  let texture;
  try { texture = await new THREE.TextureLoader().loadAsync(image); }
  catch { return clear(); }
  finally { material.removeEventListener('dispose',gone); }
  if (disposed || !latest()) { texture.dispose(); return false; }
  texture.colorSpace = THREE.SRGBColorSpace;
  material.userData.citygateRemove?.();
  const uniforms = material.uniforms?.uPreview ? material.uniforms : null;
  const before = uniforms ? null : material.map;
  const remove = () => {
    material.removeEventListener('dispose',remove);
    if (uniforms) { uniforms.uPicture.value = 0; uniforms.uPreview.value = null; }
    else { material.map = before; material.needsUpdate = true; }
    delete material.userData.citygateRemove;
    delete material.userData.citygatePicture;
    texture.dispose();
  };
  material.userData.citygateRemove = remove;
  material.userData.citygatePicture = key;
  material.addEventListener('dispose',remove);
  if (uniforms) {
    uniforms.uPreview.value = texture;
    uniforms.uPicture.value = 1;
  } else {
    material.map = texture;
    material.needsUpdate = true;
  }
  return true;
}

let keys;
async function publicKeys(refresh) {
  if (!keys || refresh) {
    keys = fetch(new URL('/api/jwks', base()), {mode: 'cors'}).then(r => {
      if (!r.ok) throw new Error(`Citygate: keys unavailable (${r.status})`);
      return r.json();
    });
    keys.catch(() => { keys = undefined; });
  }
  return keys;
}

/** Checks the signature, issuer, audience and expiry. Resolves to the claims or throws. */
export async function verifyPass(token, {world} = {}) {
  const pass = readPass(token);
  if (!pass) throw new Error('Citygate: not a pass');
  if (pass.header.alg !== 'ES256') throw new Error('Citygate: unexpected algorithm');
  let jwk = (await publicKeys()).keys.find(k => k.kid === pass.header.kid);
  if (!jwk) jwk = (await publicKeys(true)).keys.find(k => k.kid === pass.header.kid);
  if (!jwk) throw new Error('Citygate: unknown signing key');
  const key = await crypto.subtle.importKey('jwk', {kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y}, {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']);
  const [head, body, signature] = token.split('.');
  const ok = await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, key, fromBase64url(signature), utf8.encode(`${head}.${body}`));
  if (!ok) throw new Error('Citygate: bad signature');
  if (pass.iss !== base()) throw new Error('Citygate: wrong issuer');
  if (world && pass.aud !== world) throw new Error('Citygate: pass is for another world');
  if (pass.exp + SKEW < Date.now() / 1000) throw new Error('Citygate: pass expired');
  return pass;
}

/** A world's public record: name, arrival URL and gates with labels and styles. */
export async function world(id) {
  const response = await fetch(new URL(`/api/worlds/${encodeURIComponent(id)}`, base()), {mode: 'cors'});
  if (!response.ok) throw Object.assign(new Error(response.status === 404 ? `Citygate: world ${id} not found` : `Citygate: world ${id} could not be read`), {status: response.status});
  return response.json();
}

/** Connected worlds, optionally filtered. */
export async function worlds({query, limit, cursor} = {}) {
  const url = new URL('/api/worlds', base());
  for (const [name, value] of Object.entries({q: query, limit, cursor})) if (value) url.searchParams.set(name, value);
  const response = await fetch(url, {mode: 'cors'});
  if (!response.ok) throw new Error('Citygate: directory unavailable');
  const {worlds: page, total, next} = await response.json();
  return Object.assign(page, {total, next});
}

// Sign in with Citygate ------------------------------------------------------
// Your world sends a visitor to Citygate and gets them back with a pass that names them:
// a stable id for your world, their handle, display name, look and items. No passwords or emails reach you.

const signInKey = id => 'citygate-signin:' + id;

/** Sends the visitor to Citygate to sign in. They return to your arrival page with a sign-in pass. */
export function signIn({world: id} = {}) {
  if (inPreview()) throw new Error('Citygate: sign-in is disabled in the sandbox.');
  const state = toBase64url(crypto.getRandomValues(new Uint8Array(18)));
  sessionStorage.setItem(signInKey(id), state);
  const url = new URL('/jump', base());
  url.search = new URLSearchParams({from: 'citygate', to: id, signin: '1', state}).toString();
  window.location.assign(url.href);
}

/**
 * Finishes a sign-in. Pass what arrival() returned. Resolves to {id, handle, name, avatar, items, pass} for a
 * sign-in this tab started, or null when the pass is an ordinary arrival. Throws on a forged pass.
 */
export async function completeSignIn(pass, {world: id} = {}) {
  if (!pass || pass.purpose !== 'signin') return null;
  const expected = sessionStorage.getItem(signInKey(id));
  sessionStorage.removeItem(signInKey(id));
  const checked = await verifyPass(pass.token, {world: id});
  if (!expected || checked.state !== expected) throw new Error('Citygate: this sign-in was not started here');
  if (!checked.sub) throw new Error('Citygate: the pass names no account');
  return {id: checked.sub, handle: checked.traveler?.handle || null, name: checked.traveler?.name || null, avatar: checked.avatar || null, items: checked.items || [], pass: checked};
}
