import {createElement, useLayoutEffect, useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {createPortal} from './three.js';

/** Mount inside Canvas. Click by default, walk through with walk={true}. */
export function CitygatePortal({world, gate, onEnter, style, walk = false, traveler, ...props}) {
  const parent = useRef(null);
  const active = useRef(null);
  const styleKey = JSON.stringify(style || {});
  useLayoutEffect(() => {
    const portal = createPortal({world, gate, onEnter, style: JSON.parse(styleKey)});
    parent.current.add(portal.group);
    active.current = portal;
    return () => {
      active.current = null;
      portal.dispose();
    };
  }, [world, gate, onEnter, styleKey]);
  useFrame(({clock, camera}) => {
    active.current?.update(clock.elapsedTime, walk ? (traveler ? traveler.current : camera) : null);
  });
  return createElement('group', {...props, ref: parent, onClick(event) {
    event.stopPropagation();
    active.current?.enter();
  }});
}
