export const CREDIT_COSTS = {
  image: 2,
  video: 20,
  voice: 3,
  storyboard: 4,
  livePortrait: 4,
  hailuo: 8,
  klingPro: 30,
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
  if (model === 'hailuo' || model === 'seedance' || model === 'veo-fast' || model === 'veo') return CREDIT_COSTS.hailuo
  if (model === 'kling-pro' || model === 'kling-v3' || model === 'kling') return CREDIT_COSTS.klingPro
  return CREDIT_COSTS.hailuo
}
