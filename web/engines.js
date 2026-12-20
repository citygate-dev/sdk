import {configure, leave} from 'citygate';

// Scene bindings work alongside Citygate.arrival(), which the host calls once during startup.
export function trigger({world, gate = 'main', onEnter}) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(world || '') ||
      !/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(gate || '')) {
    throw new TypeError('Set a Citygate world and gate ID.');
  }
  return () => {
    if (onEnter) return onEnter({world, gate});
    if (!configure().origin) configure({origin: 'https://citygate.dev'});
    leave({world, gate});
  };
}

// Keep other pointer observers and action managers intact.
export function bindBabylon(mesh, options) {
  const enter = trigger(options);
  const events = mesh.getScene().onPointerObservable;
  const token = events.add(({pickInfo}) => {
    const hit = pickInfo?.pickedMesh;
    if (hit === mesh || hit?.isDescendantOf(mesh)) enter();
  }, 0x10); // Babylon PointerEventTypes.POINTERPICK
  return () => events.remove(token);
}

// Requires the engine's collision component as a trigger and a traveler with a rigidbody.
export function bindPlayCanvas(gateEntity, traveler, options) {
  const enter = trigger(options);
  const collision = gateEntity.collision;
  if (!collision || !traveler) throw new TypeError('Pick a collision and traveler entity.');
  const touch = entity => { if (entity === traveler) enter(); };
  collision.on('triggerenter', touch);
  return () => collision.off('triggerenter', touch);
}

export function registerAFrame(AFRAME) {
  if (AFRAME.components['citygate-portal']) return;
  AFRAME.registerComponent('citygate-portal', {
    schema: {world: {type: 'string'}, gate: {default: 'main'}},
    init() {
      this.enter = () => trigger(this.data)();
      this.el.addEventListener('click', this.enter);
    },
    remove() { this.el.removeEventListener('click', this.enter); },
  });
}
