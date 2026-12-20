import {destination} from './platforms.js';

// Explicit allowlist of complete game locations. A portal query alone grants no permission to redirect.
function game(ref) {
  if (typeof ref !== 'string' || !ref || ref.length > 512 || /[\s\\?#@]/.test(ref)) return null;
  try {
    const url = new URL(/^https:\/\//i.test(ref) ? ref : 'https://' + ref);
    if (url.protocol !== 'https:' || url.port || !url.hostname.includes('.') || url.pathname.includes('//')) return null;
    if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

export function vibeArrival(href, allowedGames = []) {
  const query = new URL(href).searchParams;
  if (query.get('portal') !== 'true') return null;
  const ref = game(query.get('ref'));
  const back = ref && allowedGames.some(value => game(value) === ref) ? ref : null;
  const color = query.get('color') || '';
  const speed = query.get('speed') || '';
  const name = query.get('username') || '';
  return {
    back,
    ...( /^(?:#?[\da-f]{6}|[a-z]{1,20})$/i.test(color) ? {color} : {}),
    ...( /^\d{1,4}(?:\.\d{1,5})?$/.test(speed) ? {speed: Number(speed)} : {}),
    ...( /^[\p{L}\p{N} ._'-]{1,32}$/u.test(name) ? {username: name} : {}),
  };
}

// Opt in separately to sharing the current game's location, a color and movement.
// A Citygate pass, account name, arbitrary query parameters and inventory never cross this bridge.
export function vibeURL({ref, color, speed, back, allowedGames = []} = {}) {
  let target = destination({platform: 'vibejam'}).url;
  if (back !== undefined) {
    target = game(back);
    if (!target || !allowedGames.some(value => game(value) === target)) throw new TypeError('Unapproved return game');
  }
  const url = new URL(target);
  if (back) url.searchParams.set('portal', 'true');
  if (ref !== undefined) {
    const self = game(ref);
    if (!self) throw new TypeError('Provide a public HTTPS game address without a query or fragment');
    url.searchParams.set('ref', self.slice('https://'.length));
  }
  if (typeof color === 'string' && /^(?:#?[\da-f]{6}|[a-z]{1,20})$/i.test(color)) url.searchParams.set('color', color);
  if (Number.isFinite(speed) && speed >= 0 && speed <= 9999) url.searchParams.set('speed', String(Number(speed.toFixed(5))));
  return url.href;
}
