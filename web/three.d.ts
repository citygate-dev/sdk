import type {Group, Object3D} from 'three'
import type {RingStyle} from 'citygate/ring'
import type {PortalOptions} from './engines.js'
export interface ThreePortalOptions extends PortalOptions {
  style?: RingStyle
  /** Whether walking in opens the gate. Left out, it does while the gate and its parents are visible. */
  enabled?: boolean
}
export interface Portal {
  group: Group
  enabled?: boolean
  /** Whether the gate opens for travelers now. enter() works either way. */
  readonly active: boolean
  update(seconds: number, traveler?: Object3D | null): void
  enter(): void
  dispose(): void
  setStyle(style: RingStyle): void
}
export function createPortal(options: ThreePortalOptions): Portal
