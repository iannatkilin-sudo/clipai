export const CREDIT_COSTS = {
  image: 2,
  video: 20,
  voice: 3,
  storyboard: 4,
} as const

export type GenerateKind = 'image' | 'video' | 'voice' | 'storyboard' | 'animate'

export function costFor(kind: GenerateKind) {
  if (kind === 'image') return CREDIT_COSTS.image
  if (kind === 'voice') return CREDIT_COSTS.voice
  if (kind === 'storyboard') return CREDIT_COSTS.storyboard
  return CREDIT_COSTS.video
}
