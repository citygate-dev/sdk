import type {Pass, Preview} from './citygate.js'
export function showJourney(arrival: Pass | Preview | null, options?: {origin?: string}): (() => void) | undefined
