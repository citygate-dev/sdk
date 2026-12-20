import type {Group, Object3D} from 'three'
import type {RingStyle} from 'citygate/ring'
import type {PortalOptions} from './engines.js'
export interface ThreePortalOptions extends PortalOptions {style?: RingStyle}
export interface Portal {
  group: Group
  update(seconds: number, traveler?: Object3D | null): void
  enter(): void
  dispose(): void
  setStyle(style: RingStyle): void
}
export function createPortal(options: ThreePortalOptions): Portal
