import {createElement, useLayoutEffect, useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {createPortal} from './three.js';

/** Mount inside Canvas. Click by default, walk through with walk={true}. A hidden gate opens for nobody; enabled overrides that. */
export function CitygatePortal({world, gate, onEnter, style, walk = false, traveler, enabled, ...props}) {
  const parent = useRef(null);
  const active = useRef(null);
  // The newest callback, read when the gate opens. A game that renders again between two steps keeps its portal.
  const enter = useRef(onEnter);
  const asks = Boolean(onEnter);
  useLayoutEffect(() => { enter.current = onEnter; });
  const on = useRef(enabled);
  useLayoutEffect(() => { on.current = enabled; if (active.current) active.current.enabled = enabled; });
  const styleKey = JSON.stringify(style || {});
  useLayoutEffect(() => {
    const portal = createPortal({world, gate, onEnter: asks ? route => enter.current?.(route) : undefined, style: JSON.parse(styleKey), enabled: on.current});
    parent.current.add(portal.group);
    active.current = portal;
    return () => {
      active.current = null;
      portal.dispose();
    };
  }, [world, gate, asks, styleKey]);
  useFrame(({clock, camera}) => {
    active.current?.update(clock.elapsedTime, walk ? (traveler ? traveler.current : camera) : null);
  });
  return createElement('group', {...props, ref: parent, onClick(event) {
    if (!active.current?.active) return;
    event.stopPropagation();
    active.current.enter();
  }});
}
