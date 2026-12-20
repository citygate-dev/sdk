#!/usr/bin/env node
// Citygate CLI · one file, no dependencies, Node 18+.
//   node citygate.mjs connect --url https://example.org/play --name "My World" [--public ./public]
//   node citygate.mjs settings
//   node citygate.mjs set --json settings.json
// connect prints one link for the world's owner to approve, waits for it, and keeps the access token in your user
// folder (~/.citygate/credentials.json, like gh or npm do), never in the project.
import {existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {homedir} from 'node:os';
import {createRequire} from 'node:module';

const DEFAULT = 'https://citygate.dev';
const FILE = '.citygate.json';
const CREDENTIALS = join(homedir(), '.citygate', 'credentials.json');
const [command, ...rest] = process.argv.slice(2);
const flags = {};
const words = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) flags[rest[i].slice(2)] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;
  else words.push(rest[i]);
}
const read = path => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return {}; } };
const saved = read(FILE);
const origin = String(flags.citygate || process.env.CITYGATE_URL || saved.citygate || DEFAULT).replace(/\/+$/, '');
const world = flags.world || saved.world;
const credentials = read(CREDENTIALS);
const key = process.env.CITYGATE_KEY || credentials[`${origin} ${world}`];

async function call(method, path, body, auth = true) {
  if (auth && !key) throw new Error(`No access to ${world || 'a world'} yet. Run "connect --url <arrival url>" and have the owner approve.`);
  const response = await fetch(origin + path, {
    method,
    redirect: 'error',
    headers: {...(body ? {'content-type': 'application/json'} : {}), ...(auth ? {'x-citygate-key': key} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Citygate answered ${response.status}`);
  return data;
}
const need = (value, name) => { if (!value || value === true) throw new Error(`Missing --${name}`); return value; };
const print = value => console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
const remember = (id, token) => {
  mkdirSync(dirname(CREDENTIALS), {recursive: true});
  writeFileSync(CREDENTIALS, JSON.stringify({...read(CREDENTIALS), [`${origin} ${id}`]: token}, null, 2) + '\n');
  try { chmodSync(CREDENTIALS, 0o600); } catch {}
};

async function wait(code, id) {
  const until = Date.now() + 15 * 60_000;
  process.stdout.write('Waiting for approval');
  while (Date.now() < until) {
    const status = await call('POST', '/api/connect/status', {connect_code: code}, false);
    if (status.status === 'approved') {
      id = status.world || id;
      remember(id, status.access_token);
      writeFileSync(FILE, JSON.stringify({citygate: origin, world: id}, null, 2) + '\n');
      print(`\nApproved. Access for this world is kept in ${CREDENTIALS} for 90 days.\nNext: node citygate.mjs settings`);
      return;
    }
    if (status.status !== 'waiting') { print(`\n${status.note || status.status}`); process.exit(1); }
    process.stdout.write('.');
    await new Promise(r => setTimeout(r, 3000));
  }
  print(`\nStill not approved. Run this again when it is:  node citygate.mjs status ${code}`);
}

// Merge proofs by world in multi-world manifests. Never overwrite malformed
// input or repurpose another world's path.
function placeProof(out, proof) {
  const current = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
  if (!current || typeof current !== 'object' || Array.isArray(current) ||
      ('worlds' in current && !Array.isArray(current.worlds))) throw new Error('Check the manifest format first.');
  let next;
  if (proof.scope || current.worlds) {
    if (!current.worlds && !current.world && Object.keys(current).length) throw new Error('Give the existing manifest its world id before adding a scope.');
    const worlds = current.worlds || (current.world ? [current] : []);
    if (worlds.some(w => w.world !== proof.world && w.scope === proof.scope)) throw new Error('That scope already belongs to another manifest entry.');
    const i = worlds.findIndex(w => w.world === proof.world);
    if (i < 0) worlds.push(proof);
    else {
      if (worlds[i].scope !== proof.scope) throw new Error('That world has a different scope.');
      worlds[i] = {...worlds[i], ...proof};
    }
    next = {...(current.worlds ? current : {}), worlds};
  } else {
    if (current.world && current.world !== proof.world) throw new Error('The existing manifest belongs to a different world.');
    next = {...current, ...proof};
  }
  mkdirSync(dirname(out), {recursive: true});
  writeFileSync(out, JSON.stringify(next, null, 2) + '\n');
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
    const out = typeof flags.public === 'string' ? `${flags.public.replace(/\/+$/, '')}/.well-known/citygate.json` : null;
    if (!started.connected) {
      if (out) {
        placeProof(out, started.proof.content);
        print(`Wrote the proof into ${out}. Deploy it at ${started.proof.file} now.`);
      } else if (started.proof.content.scope) {
        print(`Add this entry to the worlds array at ${started.proof.file}, then deploy:\n  ${JSON.stringify(started.proof.content)}`);
      } else {
        print(`Put these two fields into ${started.proof.file} (next to "gates") and deploy:\n  "world": "${started.proof.content.world}", "token": "${started.proof.content.token}"`);
      }
    }
    print(`\nThe owner opens this link, signs in and approves:\n  ${started.approve_url}\n`);
    await wait(started.connect_code, started.world);
  },
  async status() { await wait(need(words[0], 'connect code'), flags.world || saved.world); },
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
      print(`Manifest: ${report.manifest.url}\nPrivate owner sandbox: ${report.sandbox}`);
    }
    if (report.status === 'blocked') process.exitCode = 1;
    else if (flags.strict && report.status !== 'ok') process.exitCode = 2;
  },
  async settings() { print(await call('GET', `/api/worlds/${need(world, 'world')}/settings`)); },
  async set() {
    const changes = typeof flags.json === 'string' ? JSON.parse(readFileSync(flags.json, 'utf8')) : {};
    for (const name of ['visibility', 'entry', 'names']) if (typeof flags[name] === 'string') changes[name] = flags[name];
    if (typeof flags.gate === 'string') changes.gates = {...changes.gates, [flags.gate]: {to: flags.to === 'none' ? null : need(flags.to, 'to')}};
    print(await call('PUT', `/api/worlds/${need(world, 'world')}/settings`, changes));
  },
  async stats() {
    const s = await call('GET', `/api/worlds/${need(world, 'world')}/stats?days=${Number(flags.days) || 30}`);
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
    print(await call('PATCH', `/api/worlds/${need(world, 'world')}`, changes));
  },
  async worlds() {
    const {worlds} = await call('GET', `/api/worlds${words[0] ? `?q=${encodeURIComponent(words[0])}` : ''}`, null, false);
    print(worlds.map(w => `${w.id.padEnd(24)} ${w.name}  (${w.gates.length} gates)  ${w.url}`).join('\n') || 'No worlds yet.');
  },
  async show() { print(await call('GET', `/api/worlds/${words[0] || need(world, 'world')}`, null, false)); },
  async guide() { print(await (await fetch(`${origin}/api/guide?topic=${words[0] || 'overview'}`)).text()); },
};

const help = `Citygate CLI  (${origin})

  connect --url <arrival url> [--name <name>] [--public <folder>] [--scope /games/cove]   connect a world, or get access to one
  doctor [--browser] [--json] [--strict]                       inspect gates, return routes, manifest, health and readiness
  status <connect code>                                         keep waiting for that approval
  settings                                                      everything Citygate holds about the world, and the routes it enforces
  set --json <file> | --gate <id> --to <world|*|random|back|none> | --visibility public|hidden | --entry open|account
                                                                change what the owner decided (same fields as configure_world)
  stats [--days 30]                                             travelers in and out, and through which worlds
  worlds [search]                                               list connected worlds
  show [world]                                                  show one world
  guide [overview|manage|web|three|gates|protocol]              the integration guide
  admin reports | show | suspend | restore <world>              operators only, needs CITYGATE_ADMIN_KEY

Gates are placed in the world's own /.well-known/citygate.json (guide gates).`;

try {
  if (!commands[command]) print(help);
  else await commands[command]();
} catch (error) {
  console.error(`citygate: ${error.message}`);
  process.exit(1);
}
