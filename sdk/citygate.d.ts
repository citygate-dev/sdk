export type Level = 'listed' | 'connected' | 'traveler' | 'portable' | 'multiplayer'
export interface Features {level: Level, avatar?: boolean, items?: boolean, group?: boolean}
export interface Item {
  id: string
  name: string
  qty?: number
  kind?: 'food' | 'drink' | 'tool' | 'wear' | 'material' | 'book' | 'token' | 'other'
  note?: string
  origin?: string
  attested?: boolean
}
export interface Pass {
  preview?: false
  receipt?: string
  token: string
  header: {alg: string, kid: string, typ: 'citygate-pass+jwt'}
  cg: 1
  iss: string
  aud: string
  sub?: string
  iat: number
  exp: number
  jti: string
  from: {world: string, name: string, gate: string | null}
  to: {world: string, gate: string | null}
  traveler: {name: string | null, handle: string | null, account: boolean, lang: string | null}
  attested: false
  avatar?: string
  items?: Item[]
  state?: string
  purpose?: 'signin'
  instance?: string
  tour?: string
  together?: boolean
}
export type Preview = Pick<Pass, 'aud' | 'exp' | 'attested' | 'from' | 'to' | 'traveler' | 'avatar' | 'items'> &
  {preview: true, token?: never, purpose?: never, instance?: never, tour?: never, together?: never}
export interface Cargo {name?: string, avatar?: string, items?: Item[], lang?: string}
export interface Jump {
  world: string
  gate: string
  to?: string
  name?: string | null
  avatar?: string | object | null
  items?: Item[]
  lang?: string | null
}
export interface Gate {
  id: string
  label: string
  where?: string
  to: string | string[] | null
  transit?: 'tunnel' | 'none'
  style: {preset: 'ring' | 'arch' | 'plain', size?: number, ring?: string, horizon?: string,
    glow?: string, model?: string, glyphs?: boolean}
}
export interface World {
  id: string
  scope?: string
  name: string
  description: string
  url: string
  gates: Gate[]
  platforms: string[]
  kinds: string[]
  languages: string[]
  tags: string[]
  features?: Features & {identity: boolean}
  live?: {players: number, until: string}
  preview?: string
}
export function configure(options?: {origin?: string}): {origin: string | null}
export function cameFrom(world?: string): string | null
export function carried(world?: string): Cargo
export function language(supported?: string[]): string | null
export function jumpURL(options: Jump): string
export function leave(options: Jump): string
/** Decodes claims for display only. Use verifyPass before granting access. */
export function readPass(token: string): Pass | null
export function arrival(options?: {world?: string, href?: string, clean?: boolean}): Pass | Preview | null
export function verifyPass(token: string, options?: {world?: string}): Promise<Pass>
export function world(id: string): Promise<World>
/** One page of the directory, up to 50 worlds. total counts all matches; pass next as cursor until it is null. */
export function worlds(options?: {query?: string, limit?: number, cursor?: string | null}): Promise<World[] & {total: number, next: string | null}>
export function signIn(options: {world: string}): void
export function completeSignIn(pass: Pass | Preview | null, options?: {world?: string}): Promise<{
  id: string, handle: string | null, name: string | null, avatar: string | null, items: Item[], pass: Pass
} | null>
export function ready(): Promise<boolean>
export function previewGate(options: {world: string, gate: string, THREE: object, mesh: object}): Promise<boolean>
