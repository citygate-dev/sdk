import {arrival, configure, ready, leave} from 'citygate';

configure({origin: 'https://citygate.dev'});
const world = document.body.dataset.world;
const pass = world ? arrival({world}) : null;
const note = document.querySelector('output');
export const portal = {
  world: world || 'demo-world', gate: 'main', style: {light: true},
  onEnter(route) {
    if (world) leave(route);
    else note.textContent = 'Gate reached. Set data-world on body to use your own gate.';
  },
};
/** Whether this browser can draw the scene. Three.js needs WebGL 2. */
export const webgl = (() => {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch { return false; }
})();
/** Without 3D the button still opens the gate. The world is not playable then, so it does not report ready. */
export function withoutScene() {
  document.querySelector('button').onclick = () => portal.onEnter(portal);
  note.textContent = 'This browser cannot show the 3D scene, because WebGL is off or missing. The button still opens the gate.';
}
export function loaded() {
  document.querySelector('button').onclick = () => portal.onEnter(portal);
  if (pass) {
    note.textContent = 'Arrived through ' + (pass.to?.gate || 'the default gate');
    void ready();
  }
}
