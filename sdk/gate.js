// Citygate gate in one tag. No build, no code:
//   <script src="https://citygate.example/sdk/gate.js" data-world="your-world-id" defer></script>
// Shows a gate button that sends the traveler through one of the world's gates, and greets travelers who arrive
// through a gate. One tag and one button per page: open further gates with Citygate.leave({world, gate}).
//
// Options, all optional, as data- attributes on the script tag:
//   data-gate="pier"            which gate the button opens. Default: "main", or the world's only gate. A world with
//                               several gates and no "main" has to name one
//   data-label="To Adliswil"    button text, default the gate's label from Citygate
//   data-position="bottom-right" bottom-left, top-right, top-left
//   data-welcome="off"          no greeting when someone arrives
//   data-button="off"           no button, for worlds that open gates from their own code
//   data-traveler="off"         do not say under the button who arrived (name and whether signed in)
//   data-citygate="https://…"   Citygate's address, when this file is served from your own site
//
// For code: window.Citygate is the SDK once loaded, and the page gets two events.
//   citygate:arrival   detail is the pass (unverified; call Citygate.verifyPass before trusting it)
//   citygate:leave     detail is {name, avatar, items, lang}, already holding what the traveler arrived with;
//                      change it to send something else, or preventDefault() to stop
(() => {
  const script = document.currentScript;
  if (!script) return;
  if (window.__citygateGate) {
    console.warn('Citygate: only the first gate.js tag on a page is used. Open other gates from your page with Citygate.leave({world, gate}).');
    return;
  }
  window.__citygateGate = true;
  const option = (name, fallback) => script.dataset[name] ?? fallback;
  const world = option('world');
  const origin = new URL(option('citygate') || script.src).origin;
  if (!world) { console.warn('Citygate: add data-world="<your world id>" to the gate.js script tag.'); return; }

  const css = `
    :host { all: initial; box-sizing: border-box; max-width: calc(100vw - 36px); position: fixed; z-index: 2147483000; font: 600 15px/1.2 "Segoe UI", system-ui, -apple-system, sans-serif; }
    :host([data-at="bottom-right"]) { right: 18px; bottom: 18px; } :host([data-at="bottom-left"]) { left: 18px; bottom: 18px; }
    :host([data-at="top-right"]) { right: 18px; top: 18px; } :host([data-at="top-left"]) { left: 18px; top: 18px; }
    .stack > * { box-sizing: border-box; max-width: 100%; overflow-wrap: anywhere; }
    .stack { display: flex; flex-direction: column; gap: 10px; align-items: flex-end; }
    :host([data-at$="left"]) .stack { align-items: flex-start; }
    :host([data-at^="top"]) .stack { flex-direction: column-reverse; }
    button { all: unset; box-sizing: border-box; max-width: 100%; overflow-wrap: anywhere; display: inline-flex; align-items: center; gap: 10px; cursor: pointer;
      padding: 8px 16px 8px 8px; border-radius: 26px; color: #f2f7fb; background: #041826e6;
      border: 1px solid rgba(160, 195, 230, .35); box-shadow: 0 6px 24px rgba(0, 0, 0, .35); backdrop-filter: blur(6px);
      transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease; }
    button:hover { transform: translateY(-1px); border-color: #4fb4ff; box-shadow: 0 6px 28px rgba(79, 180, 255, .45); }
    button:focus-visible { outline: 2px solid #ff9a3c; outline-offset: 3px; }
    svg { width: 30px; height: 30px; flex: none; }
    button:hover .horizon { animation: ripple 1.2s ease-in-out infinite; }
    @keyframes ripple { 50% { opacity: .65; } }
    button > span { min-width: 0; }
    .via { font-weight: 500; font-size: 11px; color: #a3b6c8; display: block; letter-spacing: .02em; }
    .toast { max-width: 320px; padding: 12px 16px; border-radius: 12px; color: #f2f7fb; background: #041826f2;
      border: 1px solid rgba(160, 195, 230, .35); box-shadow: 0 6px 24px rgba(0, 0, 0, .35); font-weight: 500;
      transition: opacity .4s ease, transform .4s ease; }
    .toast b { font-weight: 700; } .toast small { display: block; margin-top: 4px; color: #a3b6c8; font-size: 12px; }
    .toast.out { opacity: 0; transform: translateY(6px); }
    @media (prefers-reduced-motion: reduce) { button, .toast { transition: none; } button:hover .horizon { animation: none; } }`;
  const ring = `<svg viewBox="0 0 32 32" aria-hidden="true"><defs><radialGradient id="h"><stop offset="0" stop-color="#d8f0ff"/><stop offset=".55" stop-color="#4fb4ff"/><stop offset="1" stop-color="#0b4f86"/></radialGradient></defs>
    <circle class="horizon" cx="16" cy="16" r="10" fill="url(#h)"/><circle cx="16" cy="16" r="12.5" fill="none" stroke="#8a93a6" stroke-width="3.2"/>
    ${Array.from({length: 9}, (_, i) => { const a = (i / 9) * Math.PI * 2 - Math.PI / 2; return `<circle cx="${(16 + Math.cos(a) * 12.5).toFixed(2)}" cy="${(16 + Math.sin(a) * 12.5).toFixed(2)}" r="1.6" fill="#ff9a3c"/>`; }).join('')}</svg>`;

  const host = document.createElement('citygate-gate');
  host.dataset.at = ['bottom-right', 'bottom-left', 'top-right', 'top-left'].includes(option('position')) ? option('position') : 'bottom-right';
  const root = host.attachShadow({mode: 'open'});
  // A constructed stylesheet is not inline CSS, so pages with a strict Content-Security-Policy still style the gate.
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = css;
    root.append(style);
  }
  const stack = document.createElement('div');
  stack.className = 'stack';
  root.append(stack);
  const mount = () => document.body.append(host);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  function toast(html, ms = 7000) {
    const note = document.createElement('div');
    note.className = 'toast';
    note.setAttribute('role', 'status');
    note.innerHTML = html;
    stack.prepend(note);
    setTimeout(() => { note.classList.add('out'); setTimeout(() => note.remove(), 450); }, ms);
  }
  const escape = text => String(text ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  import(`${origin}/sdk/citygate.js`).then(async Citygate => {
    window.Citygate = Citygate;
    const pass = Citygate.arrival({world});
    // Who arrived stays known for this tab, so the button can say who is traveling on.
    const memory = `citygate:traveler:${world}`;
    if (pass && !pass.preview) {
      try { sessionStorage.setItem(memory, JSON.stringify({name: pass.traveler?.name || null, handle: pass.traveler?.handle || null, account: Boolean(pass.traveler?.account)})); } catch { /* storage off */ }
    }
    let traveler = null;
    try { traveler = JSON.parse(sessionStorage.getItem(memory) || 'null'); } catch { /* storage off */ }
    if (pass?.preview || !traveler) traveler = pass?.traveler || null;
    if (pass) {
      window.dispatchEvent(new CustomEvent('citygate:arrival', {detail: pass}));
      if (pass.tour || pass.together) import(`${origin}/sdk/citygate-journey.js`)
        .then(({showJourney}) => showJourney(pass,{origin})).catch(() => {});
      // For async engines call ready() yourself. Simple published pages may opt into load as their ready signal.
      if (option('ready') === 'load') {
        if (document.readyState === 'complete') void Citygate.ready();
        else window.addEventListener('load', () => void Citygate.ready(), {once:true});
      }
      if (option('welcome') !== 'off') {
        const who = pass.traveler?.name || pass.traveler?.handle;
        const from = pass.from?.world && pass.from.world !== 'citygate' ? pass.from.name || pass.from.world : null;
        toast(`<b>Welcome${who ? `, ${escape(who)}` : ''}!</b>${from ? ` You came from ${escape(from)}.` : ''}<small>Arrived through Citygate</small>`);
      }
    }
    if (option('button') === 'off') return;
    const button = document.createElement('button');
    button.type = 'button';
    const as = option('traveler') !== 'off' && traveler
      ? traveler.account ? `Signed in as ${escape(traveler.name || `@${traveler.handle}`)}` : `Guest${traveler.name ? ` \u00b7 ${escape(traveler.name)}` : ''}`
      : 'Travel to another world';
    button.innerHTML = `${ring}<span><span class="label">${escape(option('label', 'Citygate'))}</span><span class="via">${as}</span></span>`;
    button.title = 'Travel to another world through Citygate';
    stack.append(button);
    // Which gate the button opens, checked against the world's record. Resolves to a gate id, or to null when the tag has
    // to name one. A lookup that failed is not an answer: it is made again, never replaced by a guess.
    const named = option('gate');
    // A page whose own policy forbids the lookup can never make it. There the tag keeps to main, as documented.
    let barred = false;
    document.addEventListener('securitypolicyviolation', event => {
      if (event.effectiveDirective === 'connect-src' && event.blockedURI.startsWith(origin)) barred = true;
    });
    const discover = () => Citygate.world(world).catch(async error => {
      // Citygate does not know the world yet. The jump says so.
      if (error.status === 404) return {gates: []};
      if (!error.status) await new Promise(done => setTimeout(done));
      if (barred) {
        if (!named) console.warn(`Citygate: this page's Content-Security-Policy does not allow connect-src ${origin}, so its gates cannot be looked up. The button uses "main". Allow it, or name the gate with data-gate.`);
        return {gates: []};
      }
      throw error;
    }).then(({gates = []}) => {
      const found = gates.find(g => g.id === (named || 'main')) || (!named && gates.length === 1 ? gates[0] : null);
      if (found && !option('label') && found.label) button.querySelector('.label').textContent = found.label;
      if (found) return found.id;
      const ids = gates.map(g => g.id).join(', ');
      // A named gate may be newer than Citygate's copy of the world's file, which the jump reads again.
      if (named) console.warn(`Citygate: "${world}" has no gate "${named}" yet. Its gates: ${ids || 'none'}. Check data-gate or your citygate.json.`);
      else if (ids) console.warn(`Citygate: "${world}" has several gates and none is called "main". Add data-gate to the gate.js tag with one of: ${ids}.`);
      return named || (ids ? null : 'main');
    });
    let chosen, late = 0;
    const look = () => { chosen = discover(); chosen.catch(() => { chosen = null; }); return chosen; };
    look();
    // The browser's Back can bring this page back as it was left, with the button still disabled.
    window.addEventListener('pageshow', event => { if (event.persisted) button.disabled = false; });
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      let gate = named;
      if (!gate) {
        // Three seconds, then the traveler gets the button back. A slow answer still counts for the next click.
        try { gate = await Promise.race([chosen || look(), new Promise((_, stop) => setTimeout(stop, 3000))]); }
        catch {
          // Twice in vain: the next click asks again instead of waiting for the same answer.
          if (late++) chosen = null;
          button.disabled = false;
          toast('Citygate did not answer.<small>You are still here. Try the gate again in a moment.</small>');
          return;
        }
      }
      if (!gate) {
        button.disabled = false;
        toast('This gate is not set up yet.<small>Site owner: name the gate with data-gate in the gate.js tag.</small>');
        return;
      }
      // Starts as what the traveler arrived with, so it travels on even if the world changes nothing.
      const kept = Citygate.carried();
      const detail = {name: kept.name, avatar: kept.avatar, items: kept.items, lang: kept.lang};
      const go = window.dispatchEvent(new CustomEvent('citygate:leave', {detail, cancelable: true}));
      if (!go) { button.disabled = false; return; }
      Citygate.leave({world, gate, name: detail.name, avatar: detail.avatar, items: detail.items, lang: detail.lang});
    });
  }).catch(error => console.warn('Citygate: the gate could not load.', error));
})();
