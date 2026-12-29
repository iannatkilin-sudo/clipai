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

export function durationSeconds(value?: string) {
  const seconds = Number(String(value || '5').replace(/s$/i, ''))
  if (seconds >= 10) return 10
  if (seconds >= 8) return 8
  return 5
}

export function videoCredits(model: string | undefined, duration?: string) {
  const seconds = durationSeconds(duration) as 5 | 8 | 10
  if (model === 'live-portrait') {
    return { 5: 4, 8: 6, 10: 8 }[seconds]
  }
  if (model === 'kling-pro' || model === 'kling-v3' || model === 'kling') {
    return { 5: 20, 8: 30, 10: 38 }[seconds]
  }
  return { 5: 8, 8: 12, 10: 15 }[seconds]
}

export function costFor(kind: GenerateKind, model?: string, duration?: string) {
  if (kind === 'image') return CREDIT_COSTS.image
  if (kind === 'voice') return CREDIT_COSTS.voice
  if (kind === 'storyboard') return CREDIT_COSTS.storyboard
  if (kind === 'video' || kind === 'animate') return videoCredits(model, duration)
  return CREDIT_COSTS.hailuo
}
