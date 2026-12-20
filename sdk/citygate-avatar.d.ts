export const MAX_BYTES: number
export class AvatarError extends Error {code: string}
type Document = Record<string, unknown>
export function parse(bytes: Uint8Array): Document
export function parseProfile(bytes: Uint8Array): Document
export function encode(avatar: Document): Uint8Array
export function project(avatar: Document, capabilities: Document): {
  view: Document
  changes: {path: string, reason: string, anchored: boolean}[]
  blocked: boolean
}
declare const codec: {
  MAX_BYTES: typeof MAX_BYTES, AvatarError: typeof AvatarError, parse: typeof parse,
  parseProfile: typeof parseProfile, encode: typeof encode, project: typeof project
}
export default codec
