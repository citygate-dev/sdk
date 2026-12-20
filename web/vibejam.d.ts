export interface VibeOptions {ref?: string, color?: string, speed?: number, back?: string, allowedGames?: string[]}
export function vibeURL(options?: VibeOptions): string
export function vibeArrival(href: string, allowedGames?: string[]): {
  back: string | null, username?: string, color?: string, speed?: number
} | null
