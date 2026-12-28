// Optional trip controls. The pass is untrusted. Only use a well-formed public tour identifier,
// never a return URL from a world. Links go to the origin the SDK uses, or to where this file was loaded from. A group's invitation stays exclusively in the Citygate tab.
export function showJourney(arrival, {origin = globalThis[Symbol.for('citygate.origin')] || new URL(import.meta.url).origin} = {}) {
  const tour = typeof arrival?.tour === 'string' && /^[\w-]{24}$/.test(arrival.tour) ? arrival.tour : null;
  const world = arrival?.to?.world;
  const together = arrival?.together === true;
  if ((!tour && !together) || typeof world !== 'string' || !/^[a-z0-9-]{1,40}$/.test(world)) return;
  const base = new URL(origin);
  if (!['https:', 'http:'].includes(base.protocol)) return;
  document.querySelector('citygate-journey')?.remove();
  const element = document.createElement('citygate-journey');
  const root = element.attachShadow({mode: 'open'});
  const css = [
    ':host{all:initial;position:fixed;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);',
    'z-index:2147483001;display:flex;align-items:center;max-width:calc(100vw - 24px);padding:3px 6px 3px 14px;',
    'border:1px solid #84bbe580;border-radius:20px;color:white;background:#071d32f2;font:600 13px/1.35 system-ui,sans-serif}',
    'a{display:block;color:#a7dbff;padding:6px 0;white-space:nowrap;text-underline-offset:3px}',
    'button{margin-left:8px;cursor:pointer;background:transparent;border:0;color:white;font-size:18px;min-width:32px;height:32px}',
    'a:focus-visible,button:focus-visible{outline:2px solid #ff9a3c}',
  ].join('');
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = css;
    root.append(style);
  }
  const control = document.createElement(together ? 'span' : 'a');
  if (together) {
    control.textContent = 'Return to your group tab for the next stop.';
  } else {
    const link = new URL('/tours/', base);
    link.search = new URLSearchParams({id: tour, after: world}).toString();
    control.href = link.href;
    control.textContent = 'Continue World Tour →';
    control.rel = 'noreferrer';
  }
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = '×';
  dismiss.setAttribute('aria-label', 'Dismiss trip controls');
  dismiss.onclick = () => element.remove();
  root.append(control, dismiss);
  document.body.append(element);
  return () => element.remove();
}
