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
const SKEW = 60;

export function configure(options = {}) {
  if (options.origin) origin = new URL(options.origin).origin;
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
const CAME = 'citygate-came-from';
const session = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };
/** The id of the world this traveler arrived from, or null. */
export const cameFrom = () => session()?.getItem(CAME) || null;

// What the traveler arrived with (name, avatar, items, language), kept for this tab. leave() sends it on unless
// the world passes its own values, so nothing is lost in a world that does not use some of it.
const CARRY = 'citygate-carry';
/** What the traveler arrived with: {name, avatar, items, lang}, each possibly undefined. */
export function carried() {
  try { return JSON.parse(session()?.getItem(CARRY) || '{}'); } catch { return {}; }
}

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
  // Whatever the world does not set travels on as it arrived. Pass items: [] to send none.
  const kept = carried();
  if (name === undefined) name = kept.name;
  if (avatar === undefined) avatar = kept.avatar;
  if (items === undefined) items = kept.items;
  if (lang === undefined) lang = kept.lang;
  const url = new URL('/jump', base());
  url.searchParams.set('from', world);
  if (gate) url.searchParams.set('gate', gate);
  if (to) url.searchParams.set('to', to);
  const back = cameFrom();
  if (back && back !== world) url.searchParams.set('back', back);
  const cargo = {};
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
  if (!href) return null;
  const url = new URL(href);
  const fragment = new URLSearchParams(url.hash.slice(1));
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
  if (pass.from?.world && pass.from.world !== 'citygate') session()?.setItem(CAME, pass.from.world);
  try {
    session()?.setItem(CARRY, JSON.stringify({
      name: pass.traveler?.name || undefined, avatar: pass.avatar || undefined,
      items: pass.items?.length ? pass.items : undefined, lang: pass.traveler?.lang || undefined,
    }));
  } catch {}
  return pass;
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
  if (!response.ok) throw new Error(`Citygate: world ${id} not found`);
  return response.json();
}

/** Connected worlds, optionally filtered. */
export async function worlds({query} = {}) {
  const url = new URL('/api/worlds', base());
  if (query) url.searchParams.set('q', query);
  const response = await fetch(url, {mode: 'cors'});
  if (!response.ok) throw new Error('Citygate: directory unavailable');
  return (await response.json()).worlds;
}

// Sign in with Citygate ------------------------------------------------------
// Your world sends a visitor to Citygate and gets them back with a pass that names them:
// a stable id for your world, their handle, display name, look and items. No passwords or emails reach you.

const SIGNIN = 'citygate-signin';

/** Sends the visitor to Citygate to sign in. They return to your arrival page with a sign-in pass. */
export function signIn({world: id} = {}) {
  const state = toBase64url(crypto.getRandomValues(new Uint8Array(18)));
  sessionStorage.setItem(SIGNIN, state);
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
  const expected = sessionStorage.getItem(SIGNIN);
  sessionStorage.removeItem(SIGNIN);
  const checked = await verifyPass(pass.token, {world: id});
  if (!expected || checked.state !== expected) throw new Error('Citygate: this sign-in was not started here');
  if (!checked.sub) throw new Error('Citygate: the pass names no account');
  return {id: checked.sub, handle: checked.traveler?.handle || null, name: checked.traveler?.name || null, avatar: checked.avatar || null, items: checked.items || [], pass: checked};
}
