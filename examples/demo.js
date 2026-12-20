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
export function loaded() {
  document.querySelector('button').onclick = () => portal.onEnter(portal);
  if (pass) {
    note.textContent = 'Arrived through ' + (pass.to?.gate || 'the default gate');
    void ready();
  }
}
