#!/usr/bin/env node
// Citygate CLI · one file, no dependencies, Node 18+.
//   node citygate.mjs connect --url https://example.org/play --name "My World" [--public ./public]
//   node citygate.mjs settings
//   node citygate.mjs reread
//   node citygate.mjs set --json settings.json
//   node citygate.mjs set --world my-world --gate main --to '*'
// connect prints one link for the world's owner to approve, waits for it, and keeps the access token in your user
// folder (~/.citygate/credentials.json, like gh or npm do), never in the project.
import {existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync} from 'node:fs';
import {dirname, join, relative} from 'node:path';
import {homedir} from 'node:os';
import {createRequire} from 'node:module';

const DEFAULT = 'https://citygate.dev';
const FILE = '.citygate.json';
const CREDENTIALS = join(homedir(), '.citygate', 'credentials.json');
const PENDING = join(homedir(), '.citygate', 'pending.json');
// What each command takes: options with a value, switches without one, and how many words. Anything else stops the
// command before it sends a request: a mistyped --world must never fall back to the saved world.
const TAKES = {
  connect: {values: ['url', 'name', 'description', 'id', 'scope', 'public', 'wait']},
  doctor: {values: ['world'], switches: ['browser', 'json', 'strict']},
  status: {values: ['world', 'wait'], words: 1},
  settings: {values: ['world']},
  reread: {values: ['world']},
  set: {values: ['world', 'json', 'visibility', 'entry', 'names', 'gate', 'to']},
  stats: {values: ['world', 'days']},
  update: {values: ['world', 'name', 'description', 'url']},
  worlds: {switches: ['all'], words: 1},
  show: {values: ['world'], words: 1},
  guide: {words: 1},
  admin: {values: ['reason'], words: 2},
};
// How this copy was started, for the commands it suggests: npm puts it into node_modules or on the PATH, and a
// downloaded file runs with node.
const SELF = (() => {
  const path = process.argv[1] || 'citygate.mjs';
  if (/[\\/]node_modules[\\/]/.test(path)) return 'npx citygate';
  if (!/\.mjs$/.test(path)) return 'citygate';
  const file = relative(process.cwd(), path) || path;
  return `node ${/\s/.test(file) ? `"${file}"` : file}`;
})();
const STAR = "Quote a star as '*', or the shell replaces it with file names.";
function parse(command, rest) {
  const {values = [], switches = [], words: most = 0} = TAKES[command];
  const known = [...values, 'citygate', ...switches];
  const flags = {};
  const words = [];
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('--')) { words.push(rest[i]); continue; }
    const at = rest[i].indexOf('=');
    const name = rest[i].slice(2, at < 0 ? undefined : at);
    if (!known.includes(name)) throw new Error(`${command} has no option --${name}. It takes ${known.map(k => '--' + k).join(', ')}.`);
    if (Object.hasOwn(flags, name)) throw new Error(`--${name} is given twice.`);
    if (switches.includes(name)) {
      if (at >= 0) throw new Error(`--${name} takes no value.`);
      flags[name] = true;
      continue;
    }
    const value = at >= 0 ? rest[i].slice(at + 1) : rest[i + 1]?.startsWith('--') ? undefined : rest[++i];
    // Only a description can be emptied.
    if (value === undefined || (!value.trim() && name !== 'description')) throw new Error(`--${name} needs a value, like --${name} <value> or --${name}=<value>.`);
    flags[name] = value;
  }
  if (words.length > most) throw new Error(`Unexpected argument "${words[most]}". ${command === 'set' ? STAR : 'Put a value with spaces in quotes.'}`);
  return {flags, words};
}
const [command, ...rest] = process.argv.slice(2);
const asksHelp = !command || ['help', '--help', '-h'].includes(command) || rest.includes('--help') || rest.includes('-h');
let flags = {}, words = [];
try {
  if (!asksHelp) {
    if (!Object.hasOwn(TAKES, command)) throw new Error(`There is no command "${command}". Run it without arguments to see them.`);
    ({flags, words} = parse(command, rest));
    if (flags.world !== undefined && !/^[a-z0-9-]{1,40}$/.test(flags.world)) throw new Error(`"${flags.world}" is not a world id. Ids use a-z, 0-9 and dashes.`);
  }
} catch (error) {
  console.error(`citygate: ${error.message}`);
  process.exit(1);
}
const read = path => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return {}; } };
const saved = read(FILE);
// Connections started in this folder, newest first: those nobody approved yet, and those that ended without approval.
const startedHere = Object.values(read(PENDING)).filter(entry => entry.folder === process.cwd()).sort((a, b) => b.at - a.at);
const over = entry => Boolean(entry.ended) || !(Date.parse(entry.expires) > Date.now());
const waitingHere = startedHere.filter(entry => !over(entry));
const wanted = flags.citygate?.replace(/\/+$/, '');
const resumed = command === 'status' ? waitingHere.find(entry => (words[0] ? entry.code === words[0] : (!flags.world || entry.world === flags.world) && (!wanted || entry.origin === wanted))) : null;
const origin = String(resumed?.origin || flags.citygate || process.env.CITYGATE_URL || saved.citygate || DEFAULT).replace(/\/+$/, '');
const world = flags.world || saved.world;
const credentials = read(CREDENTIALS);
// The world this folder works with is an id at one service. The same id at another service is another world.
const home = {world: saved.world, origin: String(saved.citygate || DEFAULT).replace(/\/+$/, '')};
const another = entry => entry.world !== home.world || entry.origin !== home.origin;
// Naming the world settles which one a command means, unless a request here is for that id at another service.
const unsettled = entry => another(entry) && (!flags.world || (entry.world === flags.world && entry.origin !== origin && !flags.citygate));
const at = entry => (entry.origin === home.origin ? entry.world : `${entry.world} at ${entry.origin}`);
const key = process.env.CITYGATE_KEY || credentials[`${origin} ${world}`];

async function call(method, path, body, auth = true) {
  // The folder still names its earlier world while a new one waits. Nobody should have to guess which one a command means.
  const next = waitingHere.find(unsettled);
  const naming = entry => (entry.origin === home.origin ? '--world' : '--world and --citygate');
  if (auth && next) throw new Error(`${at(next)} still waits for approval in this folder. Run "status" to finish it, or name the world this command is for with ${naming(next)}.`);
  const ended = startedHere.find(entry => over(entry) && !entry.passed && unsettled(entry));
  const meant = `--world ${flags.world || saved.world}${ended?.origin === home.origin ? '' : ` --citygate ${origin}`}`;
  if (auth && saved.world && ended) throw new Error(`The connection for ${at(ended)} started in this folder ended without approval, and the folder still names ${saved.world}${ended.origin === home.origin ? '' : ` at ${home.origin}`}. Start it again with "connect", or say which world you mean with ${meant}.`);
  if (auth && !key) throw new Error(`No access to ${world || 'a world'} yet. Run "connect --url <arrival url>" and have the owner approve.`);
  const response = await fetch(origin + path, {
    method,
    redirect: 'error',
    headers: {...(body ? {'content-type': 'application/json'} : {}), ...(auth ? {'x-citygate-key': key} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.message || `Citygate answered ${response.status}`), {status: response.status});
  // Naming the folder's own world settles which one it works with.
  if (auth && flags.world && flags.world === home.world && origin === home.origin && startedHere.some(over)) settle();
  return data;
}
const need = (value, name) => { if (!value || value === true) throw new Error(`Missing --${name}`); return value; };
const print = value => console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
// Files only this user may read, outside the project.
const keep = (path, data) => {
  mkdirSync(dirname(path), {recursive: true, mode: 0o700});
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', {mode: 0o600});
  try { chmodSync(path, 0o600); } catch {}
};
const remember = (id, token) => keep(CREDENTIALS, {...read(CREDENTIALS), [`${origin} ${id}`]: token});
// One request per folder, service and world, so two projects connecting the same world never replace each other's.
// Requests of other folders that ran out are kept for a month: their folders have not been told yet.
const MONTH = 30 * 86_400_000;
const pending = change => keep(PENDING, Object.fromEntries(Object.entries(read(PENDING)).filter(([, entry]) => Date.parse(entry.expires) + MONTH > Date.now()).flatMap(([id, entry]) => {
  const next = change(entry);
  return next ? [[id, next]] : [];
})));
// This folder's world is decided: what ended here without approval no longer matters.
// A request still waiting here can be finished with status; if it never is, the later decision stands (passed).
const settle = code => pending(entry => (entry.code === code ? null : entry.folder !== process.cwd() ? entry : over(entry) ? null : code ? {...entry, passed: true} : entry));
const end = code => pending(entry => (entry.code === code ? {...entry, ended: true} : entry));

// Asks until the owner decides. Exit codes: 0 approved, 1 denied or ended, 2 still waiting.
async function wait(code, id) {
  const minutes = Number(flags.wait ?? 15);
  if (!Number.isFinite(minutes) || minutes < 0) throw new Error('--wait is a number of minutes.');
  const until = Date.now() + minutes * 60_000;
  const later = () => { print(`\nNot approved yet. Continue with:  ${SELF} status`); process.exit(2); };
  process.once('SIGINT', later);
  process.stdout.write('Waiting for approval');
  for (;;) {
    let status;
    // A dropped connection or a busy server says nothing about the approval, so it only means asking again.
    try { status = await call('POST', '/api/connect/status', {connect_code: code}, false); }
    catch (error) { if (error.status && error.status < 500 && error.status !== 429) throw error; }
    if (status?.status === 'approved') {
      id = status.world || id;
      remember(id, status.access_token);
      settle(code);
      writeFileSync(FILE, JSON.stringify({citygate: origin, world: id}, null, 2) + '\n');
      print(`\nApproved. This folder now works with ${id}. Its access is kept in ${CREDENTIALS} for 90 days.\nNext: ${SELF} settings`);
      return;
    }
    if (status && status.status !== 'waiting') { end(code); print(`\n${status.note || status.status}`); process.exit(1); }
    if (Date.now() >= until) later();
    process.stdout.write(status ? '.' : '?');
    await new Promise(r => setTimeout(r, Math.max(0, Math.min(3000, until - Date.now()))));
  }
}

// Merge proofs by world in multi-world manifests. Never overwrite malformed
// input or repurpose another world's path.
// shared: a page at the top of a shared host uses the host's file, next to whatever is listed there.
const FILE_BYTES = 64 * 1024;
function placeProof(out, proof, shared) {
  const current = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
  if (!current || typeof current !== 'object' || Array.isArray(current) ||
      ('worlds' in current && !Array.isArray(current.worlds))) throw new Error('Check the manifest format first.');
  let next;
  if (proof.scope || current.worlds || (shared && current.world && current.world !== proof.world)) {
    if (!current.worlds && !current.world && Object.keys(current).length) throw new Error('Give the existing manifest its world id before adding a scope.');
    const worlds = current.worlds || (current.world ? [current] : []);
    const other = worlds.find(w => w.world !== proof.world && w.scope === proof.scope);
    if (other && !(shared && !proof.scope)) throw new Error(proof.scope ? `The scope ${proof.scope} already belongs to "${other.world}" in ${out}.` : `${out} already lists "${other.world}" without a scope, and one site has one such world. The file was left as it was. Correct that entry's "world" to "${proof.world}" if it is this world, or connect this one with --scope.`);
    const i = worlds.findIndex(w => w.world === proof.world);
    if (i < 0) worlds.push(proof);
    else {
      if (worlds[i].scope !== proof.scope) throw new Error('That world has a different scope.');
      worlds[i] = {...worlds[i], ...proof};
    }
    next = {...(current.worlds ? current : {}), worlds};
  } else {
    if (current.world && current.world !== proof.world) throw new Error(`${out} says "world": "${current.world}", but Citygate knows this site as "${proof.world}". The file was left as it was.\nIf this is that world, change "world" in the file to "${proof.world}" and run connect again: the gates in the file stay.\nIf the file belongs to another project, point --public at the right folder. A new --id does not replace "${proof.world}".`);
    next = {...current, ...proof};
  }
  // Indented while it fits. Citygate does not read a larger file, and the worlds already in it would stop updating.
  const size = text => Buffer.byteLength(text);
  const compact = JSON.stringify(next) + '\n';
  const text = size(JSON.stringify(next, null, 2) + '\n') <= FILE_BYTES ? JSON.stringify(next, null, 2) + '\n' : compact;
  if (size(text) > FILE_BYTES) throw new Error(`${out} would have ${size(text)} bytes with this world, and Citygate reads files up to ${FILE_BYTES} bytes. The file was left as it was. Shorten gate labels, places or styles, or move a world to its own site.`);
  mkdirSync(dirname(out), {recursive: true});
  writeFileSync(out, text);
  return text === compact;
}

// The root of a shared host uses the same file as the pages at its top, like /game.html, which are worlds of their own.
// True when every other world listed without a scope is known to be such a page. A world Citygate cannot place may as
// well be this same site under an earlier id, so then nothing is written and a person decides.
async function besidePages(out, started) {
  let current;
  try { current = JSON.parse(readFileSync(out, 'utf8')); } catch { return false; }
  const listed = [Array.isArray(current?.worlds) ? current.worlds : [current]].flat().filter(entry => entry?.world && !entry.scope && entry.world !== started.world);
  // Already side by side in the list: someone decided that, for example after the message below.
  if (Array.isArray(current?.worlds) && current.worlds.some(entry => entry?.world === started.world && !entry.scope)) return true;
  const host = new URL(flags.url).origin;
  const isPage = address => { try { const url = new URL(address); return url.origin === host && /^\/[^/]+\.html?$/i.test(url.pathname); } catch { return false; } };
  for (const {world: id} of listed) {
    const here = startedHere.find(entry => entry.world === id && entry.origin === origin)?.url;
    const address = here || (await call('GET', `/api/worlds/${encodeURIComponent(id)}`, null, false).catch(() => null))?.url;
    if (isPage(address)) continue;
    throw new Error(`${out} lists "${id}"${address ? ` (${address})` : ''}, and Citygate knows ${host}/ as "${started.world}". The file was left as it was.\nIf "${id}" is this same site, change its "world" to "${started.world}" and run connect again: the gates in the file stay.\nIf "${id}" is a page of its own on this host, make the file a list with its whole entry and this one, then run connect again:\n  {"worlds": [{"world": "${id}", …}, ${JSON.stringify({...started.proof.content, token: '…'})}]}\nIf the file belongs to another project, point --public at the right folder.`);
  }
  return listed.length > 0;
}

// Optional, first-load check only. No cookies or CLI credentials in Chromium.
// A script tag alone cannot establish that a game is ready or a gate works.
async function browserCheck(url) {
  let chromium;
  try { ({chromium} = createRequire(join(process.cwd(), 'package.json'))('playwright')); }
  catch { return {id: 'browser', status: 'unknown', message: 'Playwright not found in this project. Install playwright and its Chromium browser to enable this check.'}; }
  let browser;
  try {
    try { browser = await chromium.launch({headless: true}); }
    catch { browser = await chromium.launch({headless: true, channel: 'chrome'}); }
    const page = await browser.newPage({serviceWorkers: 'block'});
    const target = new URL(url);
    await page.route('**/*', route => {
      const req = route.request();
      const dest = new URL(req.url());
      if (!['GET', 'HEAD'].includes(req.method()) || (req.isNavigationRequest() && dest.origin !== target.origin) ||
          (dest.origin === new URL(origin).origin && /^\/(jump|api\/jumps)(\/|$)/.test(dest.pathname))) return route.abort();
      return route.continue();
    });
    const response = await page.goto(target.href, {waitUntil: 'domcontentloaded', timeout: 15000});
    if (!response?.ok()) return {id: 'browser', status: 'blocked', message: `Arrival page returned HTTP ${response?.status() || 'error'}.`};
    await page.waitForFunction(() => typeof window.Citygate?.arrival === 'function', null, {timeout: 4000}).catch(() => {});
    const global = await page.evaluate(() => typeof window.Citygate?.arrival === 'function');
    const sdk = await page.evaluate(() => performance.getEntriesByType('resource').some(r => /\/sdk\/(gate|citygate)\.js([?#]|$)/.test(r.name)));
    return {id: 'browser', status: global ? 'ok' : 'unknown', message: (global ? 'Page loaded and the global SDK is available.' : sdk ? 'Page requested the SDK. Initialization is unconfirmed.' : 'Page loaded. A bundled SDK may be invisible.') + ' Use the sandbox to check readiness and return.'};
  } catch { return {id: 'browser', status: 'unknown', message: 'Chromium or the arrival page did not load. Check Playwright, redirects and connectivity.'}; }
  finally { await browser?.close(); }
}

const commands = {
  async connect() {
    const body = {url: need(flags.url, 'url')};
    for (const name of ['name', 'description', 'id', 'scope']) if (typeof flags[name] === 'string') body[name] = flags[name];
    const started = await call('POST', '/api/connect', body, false);
    // Kept before anything else, so the request survives a closed terminal.
    settle();
    keep(PENDING, {...read(PENDING), [`${origin} ${started.world} ${process.cwd()}`]: {code: started.connect_code, world: started.world, url: flags.url, origin, folder: process.cwd(), expires: started.expires, at: Date.now()}});
    const out = typeof flags.public === 'string' ? `${flags.public.replace(/\/+$/, '')}/.well-known/citygate.json` : null;
    if (!started.connected) {
      if (out) {
        const compact = placeProof(out, started.proof.content, started.proof.shared || (started.proof.pages && await besidePages(out, started)));
        print(`Wrote the proof into ${out}. Deploy it at ${started.proof.file} now.${compact ? `\nThe file is written without spaces, because Citygate reads up to ${FILE_BYTES / 1024} KB. Keep it that way in your build.` : ''}`);
      } else if (started.proof.content.scope || started.proof.fileOnly) {
        print(`Add this entry to the worlds array at ${started.proof.file}, then deploy:\n  ${JSON.stringify(started.proof.content)}`);
      } else {
        print(`Put these two fields into ${started.proof.file} (next to "gates") and deploy:\n  "world": "${started.proof.content.world}", "token": "${started.proof.content.token}"\nIf the file has a "worlds" list, add this to that list instead and keep the other entries:\n  ${JSON.stringify(started.proof.content)}`);
      }
      if (started.proof.note) print(started.proof.note);
    }
    print(`\nThe owner opens this link, signs in and approves:\n  ${started.approve_url}\n`);
    await wait(started.connect_code, started.world);
  },
  async status() {
    if (!words[0] && !resumed) throw new Error(`No connection${flags.world ? ` for ${flags.world}` : ''} waits for approval in this folder. Start one with "connect --url <arrival url>".`);
    await wait(words[0] || resumed.code, resumed?.world || world);
  },
  async doctor() {
    const report = await call('GET', `/api/worlds/${encodeURIComponent(need(world, 'world'))}/doctor`);
    if (flags.browser) {
      report.checks.push(await browserCheck(report.url));
      report.status = ['blocked', 'pending', 'warning', 'unknown'].find(s => report.checks.some(c => c.status === s)) || 'ok';
    }
    if (flags.json) print(report);
    else {
      print(`${report.world} · ${report.status}`);
      for (const check of report.checks) print(`${check.status.padEnd(8)} ${check.id.padEnd(13)} ${check.message}`);
      print(`Manifest: ${report.manifest.url}${report.manifest.checkedAt ? `, last read ${report.manifest.checkedAt}` : ''}. After a deploy: ${SELF} reread\nPrivate owner sandbox: ${report.sandbox}`);
    }
    if (report.status === 'blocked') process.exitCode = 1;
    else if (flags.strict && report.status !== 'ok') process.exitCode = 2;
  },
  async settings() { print(await call('GET', `/api/worlds/${need(world, 'world')}/settings`)); },
  async reread() {
    const row = await call('POST', `/api/worlds/${need(world, 'world')}/file`);
    const lead = to => (to == null ? 'shut' : Array.isArray(to) ? to.join(', ') : to);
    print(row.fileError ? `The file could not be read, so the gates stay as they were: ${row.fileError}`
      : row.gatesFromFile ? 'Read the file now. Gates in it:' : row.gatesFrom === 'default' ? 'Read now. The file lists no gates; this is the one Citygate gives every world:' : 'Read now. The file lists no gates; these were placed through the API:');
    for (const gate of row.gates || []) print(`  ${gate.id.padEnd(20)} ${lead(gate.to)}${gate.where ? `  (${gate.where})` : ''}`);
    for (const problem of row.problems || []) print(`Problem: ${problem}`);
    if (row.fileError || row.problems?.length) process.exitCode = 1;
    else if ((row.gates || []).some(gate => gate.to == null)) print(`\nA new gate starts shut. Point it with: ${SELF} set --gate <id> --to <world>`);
  },
  async set() {
    const changes = flags.json ? JSON.parse(readFileSync(flags.json, 'utf8')) : {};
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error(`${flags.json} must hold a JSON object of settings.`);
    const plain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
    if (changes.gates !== undefined && !Array.isArray(changes.gates)) {
      if (!plain(changes.gates)) throw new Error(`"gates" in ${flags.json} must be an object by gate id, like {"main": {"to": "a-world"}}.`);
      // Checked before flags are added to it: joined with them a broken entry would look like a complete one.
      const broken = Object.keys(changes.gates).find(id => !plain(changes.gates[id]));
      if (broken !== undefined) throw new Error(`The gate ${broken} in ${flags.json} needs an object, like {"to": "a-world"}. Nothing was changed.`);
    }
    // As an object a repeated id cannot be seen, and joining the entries would drop settings of one of them.
    if (Array.isArray(changes.gates)) {
      const ids = changes.gates.map(gate => gate?.id);
      if (ids.some(id => typeof id !== 'string')) throw new Error(`Each gate in ${flags.json} needs its id.`);
      const twice = ids.find((id, i) => ids.indexOf(id) !== i);
      if (twice !== undefined) throw new Error(`${flags.json} lists the gate ${twice} twice. Put its settings into one entry.`);
    }
    for (const name of ['visibility', 'entry', 'names']) {
      if (!flags[name]) continue;
      if (changes[name] !== undefined) throw new Error(`${flags.json} and --${name} both set ${name}. Keep one.`);
      changes[name] = flags[name];
    }
    if (flags.gate || flags.to) {
      const id = need(flags.gate, 'gate');
      const to = need(flags.to, 'to');
      const ids = to.split(',').map(part => part.trim());
      for (const part of ids) if (part !== '*' && !/^[a-z0-9-]{1,40}$/.test(part)) throw new Error(`"${part}" is not a world id. ${STAR}`);
      if (ids.length > 1 && ids.some(part => ['*', 'random', 'back', 'none'].includes(part))) throw new Error('A list of destinations holds world ids only, like --to cove,mill.');
      const gates = Array.isArray(changes.gates) ? Object.fromEntries(changes.gates.map(g => [g.id, g])) : changes.gates;
      if (gates?.[id]?.to !== undefined) throw new Error(`${flags.json} and --to both say where ${id} leads. Keep one.`);
      changes.gates = {...gates, [id]: {...gates?.[id], to: to === 'none' ? null : ids.length > 1 ? ids : to}};
    }
    if (!Object.keys(changes).length) throw new Error('Nothing to change. Give --gate and --to, --visibility, --entry, --names or --json <file>.');
    print(await call('PUT', `/api/worlds/${need(world, 'world')}/settings`, changes));
  },
  async stats() {
    const days = Number(flags.days ?? 30);
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('--days is a whole number from 1 to 90.');
    const s = await call('GET', `/api/worlds/${need(world, 'world')}/stats?days=${days}`);
    const list = rows => rows.map(r => `${r.world} ${r.travelers}`).join(', ') || 'nobody yet';
    print(`${s.world}, last ${s.days} days: ${s.started ?? s.arrivals} starts, ${s.read ?? 'unknown'} passes read, ${s.ready ?? 'unknown'} scenes ready
  continued: ${s.onward ?? 'unknown'}, returned: ${s.returned ?? 'unknown'}
  confirmed from: ${list(s.confirmedFrom || [])}
  confirmed to:   ${list(s.confirmedTo || [])}`);
  },
  async admin() {
    const admin = process.env.CITYGATE_ADMIN_KEY;
    if (!admin) throw new Error('Set CITYGATE_ADMIN_KEY.');
    const [action, id] = words;
    const go = async (method, path, body) => {
      const response = await fetch(origin + path, {method, headers: {'x-citygate-admin': admin, ...(body ? {'content-type': 'application/json'} : {})}, body: body ? JSON.stringify(body) : undefined});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Citygate answered ${response.status}`);
      return data;
    };
    if (action === 'reports') return print((await go('GET', '/api/admin/reports')).reports.map(r => `${r.at.slice(0, 16)}  ${r.world.padEnd(20)} ${r.reason.padEnd(14)} ${r.details.replace(/\s+/g, ' ').slice(0, 80)}${r.contact ? `  (${r.contact})` : ''}`).join('\n') || 'No reports.');
    if (action === 'show') return print(await go('GET', `/api/admin/worlds/${need(id, 'world')}`));
    if (action === 'suspend') return print(await go('POST', `/api/admin/worlds/${need(id, 'world')}`, {status: 'suspended', reason: typeof flags.reason === 'string' ? flags.reason : ''}));
    if (action === 'restore') return print(await go('POST', `/api/admin/worlds/${need(id, 'world')}`, {status: 'verified'}));
    throw new Error('admin reports | show <world> | suspend <world> [--reason …] | restore <world>');
  },
  async update() {
    const changes = {};
    for (const name of ['name', 'description', 'url']) if (typeof flags[name] === 'string') changes[name] = flags[name];
    if (!Object.keys(changes).length) throw new Error('Nothing to change. Give --name, --description or --url.');
    print(await call('PATCH', `/api/worlds/${need(world, 'world')}`, changes));
  },
  async worlds() {
    const page = cursor => call('GET', `/api/worlds?${new URLSearchParams({...(words[0] ? {q: words[0]} : {}), ...(cursor ? {cursor} : {})})}`, null, false);
    const line = w => `${w.id.padEnd(24)} ${w.name}  (${w.gates.length} gates)  ${w.url}`;
    // Pages are cut by position. A world connected meanwhile can move one onto the next page, so each is printed once.
    const seen = new Set();
    let total, next;
    do {
      const got = await page(next);
      if (got.next && got.next === next) break;
      ({total, next} = got);
      for (const w of got.worlds) if (!seen.has(w.id)) { seen.add(w.id); print(line(w)); }
    } while (flags.all && next);
    if (!seen.size) print(words[0] ? `No world matches "${words[0]}".` : 'No worlds yet.');
    // A note for people, not part of the list.
    if (next) console.error(`\nShowing ${seen.size} of ${total} worlds. For the rest: ${SELF} worlds${words[0] ? ` "${words[0]}"` : ''} --all, or add a word to search for.`);
  },
  async show() { print(await call('GET', `/api/worlds/${words[0] || need(world, 'world')}`, null, false)); },
  async guide() { print(await (await fetch(`${origin}/api/guide?topic=${words[0] || 'overview'}`)).text()); },
};

const help = `Citygate CLI  (${origin})

  connect --url <arrival url> [--name <name>] [--public <folder>] [--scope /games/cove]   connect a world, or get access to one
  doctor [--browser] [--json] [--strict]                       inspect gates, return routes, manifest, health and readiness
  status [--world <id>] [--wait <minutes>]                      continue waiting for an approval started in this folder
  settings                                                      everything Citygate holds about the world, and the routes it enforces
  reread                                                        read the world's citygate.json now, right after a deploy that changed it
  set --json <file> | --gate <id> --to <world|world,world|'*'|random|back|none> | --visibility public|hidden | --entry open|account | --names all|signed-in
                                                                change what the owner decided (same fields as configure_world)
  stats [--days 30]                                             travelers in and out, and through which worlds
  update [--name <name>] [--description <text>] [--url <url>]   change how the world introduces itself
  worlds [search] [--all]                                       list connected worlds, the first 50 or all of them
  show [world]                                                  show one world
  guide [overview|manage|web|three|gates|protocol]              the integration guide
  admin reports | show | suspend | restore <world>              operators only, needs CITYGATE_ADMIN_KEY

Commands about one world use the one this folder is connected to, or --world <id>. Write options as --name value or
--name=value. connect and status exit with 0 once approved, 1 when refused or ended, 2 while still waiting. An option that is unknown, repeated or empty stops the command before anything is sent.
Gates are placed in the world's own /.well-known/citygate.json (guide gates).`;

try {
  if (asksHelp) print(help);
  else await commands[command]();
} catch (error) {
  console.error(`citygate: ${error.message}`);
  process.exit(1);
}
