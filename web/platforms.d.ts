type Region = {region: string, x?: number, y?: number, z?: number}
export type Destination =
  | {platform: 'decentraland', realm: string}
  | ({platform: 'secondlife'} & Region)
  | ({platform: 'opensim', grid: string} & Region)
  | {platform: 'vrchat', worldId: string}
  | {platform: 'roblox', shareUrl: string}
  | {platform: 'vibejam'}
export interface Launch {
  platform: Destination['platform']
  url: string
  fallback: string
  returnMode: 'prompt' | 'none' | 'opt-in'
}
export function destination(input: Destination): Launch
