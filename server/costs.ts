export const CREDIT_COSTS = {
  image: 2,
  video: 20,
  voice: 3,
  storyboard: 4,
  livePortrait: 3,
  seedance: 25,
  klingV3: 20,
  veoFast: 18,
} as const

export type GenerateKind = 'image' | 'video' | 'voice' | 'storyboard' | 'animate'

export function costFor(kind: GenerateKind, model?: string) {
  if (kind === 'image') return CREDIT_COSTS.image
  if (kind === 'voice') return CREDIT_COSTS.voice
  if (kind === 'storyboard') return CREDIT_COSTS.storyboard
  if ((kind === 'video' || kind === 'animate') && model === 'live-portrait') return CREDIT_COSTS.livePortrait
  if (model === 'seedance') return CREDIT_COSTS.seedance
  if (model === 'kling-v3' || model === 'kling-pro') return CREDIT_COSTS.klingV3
  if (model === 'veo-fast' || model === 'veo') return CREDIT_COSTS.veoFast
  return CREDIT_COSTS.video
}
