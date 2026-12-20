export interface PortalOptions {
  world: string
  gate?: string
  /** Replaces navigation. Call Citygate.leave in this callback to continue. */
  onEnter?: (route: {world: string, gate: string}) => void
}
export function trigger(options: PortalOptions): () => void
export function bindBabylon(mesh: {getScene(): {onPointerObservable: object}}, options: PortalOptions): () => void
export function bindPlayCanvas(gateEntity: {collision?: object | null}, traveler: object, options: PortalOptions): () => void
export function registerAFrame(AFRAME: {components: object, registerComponent: Function}): void
