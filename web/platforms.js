// Hand-off only. These helpers never read the address bar or forward Citygate cargo.
function check(ok, message) {
  if (!ok) throw new TypeError(message);
}

const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

function coordinates({region, x = 128, y = 128, z = 25}, limit) {
  check(typeof region === 'string' && /^[\p{L}\p{N} _'-]{1,80}$/u.test(region) && region.trim() === region,
    'Enter a region name.');
  check([x, y, z].every(Number.isSafeInteger) && Math.min(x, y, z) >= 0 && Math.max(x, y) <= limit && z <= 65535,
    'Use whole coordinates within the region.');
  return [encodeURIComponent(region), x, y, z].join('/');
}

function roblox(link) {
  let u;
  try { u = new URL(link); } catch { throw new TypeError('Enter a Roblox game or experience link.'); }
  check(u.origin === 'https://www.roblox.com' && !u.username && !u.password && !u.hash,
    'Use an HTTPS link to www.roblox.com.');
  const game = /^\/games\/([1-9]\d{0,19})(?:\/[\w-]*)?$/.exec(u.pathname);
  if (game && !u.search) return u.origin + '/games/' + game[1];
  const type = u.searchParams.get('type');
  const code = u.searchParams.get('code');
  check(u.pathname === '/share' && ['ExperienceDetails', 'ExperienceInvite'].includes(type) &&
    /^[a-z0-9_-]{12,128}$/i.test(code || '') &&
    [...u.searchParams.keys()].every(k => ['type', 'code', 'stamp'].includes(k)),
    'Use a public experience share link or a /games/ID link.');
  return u.origin + '/share?' + new URLSearchParams({code, type});
}

export function destination(input) {
  const platform = input?.platform;
  function link(url, returnMode, fallback = url) {
    return {platform, url, fallback, returnMode};
  }
  switch (platform) {
    case 'decentraland': {
      const {realm} = input;
      check(typeof realm === 'string' && realm.length <= 253 && dnsName.test(realm) && /\.eth$/i.test(realm),
        'Use a Decentraland World name ending in .eth.');
      return link('decentraland://?realm=' + realm, 'prompt', '/goto ' + realm);
    }
    case 'secondlife':
      return link('https://maps.secondlife.com/secondlife/' + coordinates(input, 255), 'prompt');
    case 'opensim': {
      const {grid, region} = input;
      const [host, port, ...extra] = typeof grid === 'string' ? grid.split(':') : [];
      check(host && host.length <= 253 && dnsName.test(host) && /^[1-9]\d{0,4}$/.test(port || '') &&
        Number(port) <= 65535 && !extra.length, 'Use grid.example.org:8002 with the grid’s own port.');
      return link('hop://' + grid + '/' + coordinates(input, 65535), 'prompt', grid + ':' + region);
    }
    case 'vrchat':
      check(typeof input.worldId === 'string' && /^wrld_[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(input.worldId),
        'Use a VRChat world ID starting with wrld_.');
      return link('https://vrchat.com/home/world/' + input.worldId, 'none');
    case 'roblox':
      return link(roblox(input.shareUrl), 'none');
    case 'vibejam':
      return link('https://vibejam.com/portal/2026', 'opt-in');
    default:
      throw new TypeError('Choose a supported destination.');
  }
}
