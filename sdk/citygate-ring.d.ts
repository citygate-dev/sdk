import type {Group} from 'three'
export interface RingStyle {
  size?: number
  ring?: string
  horizon?: string
  glow?: string
  glyphs?: boolean
  preset?: 'ring' | 'arch' | 'plain'
  label?: string
  light?: boolean
}
export function createRing(THREE: typeof import('three'), options?: RingStyle): {
  group: Group
  update(time: number, near?: number, leaving?: number): void
  dispose(): void
  setStyle(style: RingStyle): void
}
