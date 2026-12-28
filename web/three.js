import * as THREE from 'three';
import {createRing} from 'citygate/ring';
import {trigger} from './engines.js';

/** Position the group's origin on the ground. Pass an eye or torso Object3D to update to walk through. */
export function createPortal(options) {
  const activate = trigger(options);
  const ring = createRing(THREE, options.style);
  const {group} = ring;
  const previous = new THREE.Vector3();
  const current = new THREE.Vector3();
  let tracked = null;
  let disposed = false;
  // A gate nobody can see must not send anybody away. enabled = true or false decides regardless of what is visible.
  const active = () => {
    if (typeof portal.enabled === 'boolean') return portal.enabled;
    for (let at = group; at; at = at.parent) if (!at.visible) return false;
    return true;
  };

  function enter() {
    if (!disposed) activate();
  }

  function update(seconds, traveler) {
    if (disposed) return;
    if (!traveler) {
      tracked = null;
      ring.update(seconds);
      return;
    }
    traveler.getWorldPosition(current);
    group.worldToLocal(current);
    const {center, preset, apertureRadius: radius, apertureBottomY: bottom} = group.userData.citygate;
    // Intersect the entire step with the gate's *local* plane, even on a dropped frame.
    const crossed = tracked === traveler && previous.z !== 0 &&
      (previous.z > 0 ? current.z <= 0 : current.z >= 0);
    let inside = false;
    if (crossed) {
      const t = previous.z / (previous.z - current.z);
      const x = previous.x + (current.x - previous.x) * t;
      const y = previous.y + (current.y - previous.y) * t;
      const dy = preset === 'arch' ? Math.max(0, y - center.y) : y - center.y;
      inside = y >= bottom && x * x + dy * dy <= radius * radius;
    }
    const distance = Math.hypot(current.x, current.y - center.y, current.z);
    ring.update(seconds, Math.max(0, 1 - distance / (radius * 3)), inside && active() ? 1 : 0);
    previous.copy(current);
    tracked = traveler;
    if (inside && active()) enter();
  }

  function dispose() {
    disposed = true;
    group.removeFromParent();
    ring.dispose();
    tracked = null;
  }

  const portal = {group, update, enter, dispose, setStyle: ring.setStyle, enabled: options.enabled, get active() { return active(); }};
  return portal;
}
