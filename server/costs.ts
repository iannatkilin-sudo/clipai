export const CREDIT_COSTS = {
  image: 2,
  video: 20,
  voice: 3,
  storyboard: 4,
  livePortrait: 4,
  hailuo: 18,
  klingPro: 24,
  seedance: 25,
  klingV3: 20,
  veoFast: 18,
  restore: 22,
  lipsync: 9,
  song: 25,
} as const

export type GenerateKind = 'image' | 'video' | 'voice' | 'storyboard' | 'animate' | 'restore' | 'lipsync' | 'song'

export function durationSeconds(value?: string) {
  const seconds = Number(String(value || '6').replace(/s$/i, ''))
  if (seconds >= 10) return 10
  if (seconds >= 8) return 8
  if (seconds >= 6) return 6
  return 5
}

export function videoCredits(model: string | undefined, duration?: string) {
  const seconds = durationSeconds(duration)
  if (model === 'live-portrait') return 4
  if (model === 'kling-pro' || model === 'kling-v3' || model === 'kling') return 24
  return seconds >= 10 ? 29 : 18
}

export function discountedCredits(cost: number) {
  return Math.max(1, Math.round(cost * 0.75))
}

export function costFor(kind: GenerateKind, model?: string, duration?: string, discount = false) {
  const cost =
    kind === 'image'
      ? CREDIT_COSTS.image
      : kind === 'voice'
        ? CREDIT_COSTS.voice
        : kind === 'storyboard'
          ? CREDIT_COSTS.storyboard
          : kind === 'restore'
            ? CREDIT_COSTS.restore
            : kind === 'lipsync'
              ? CREDIT_COSTS.lipsync
              : kind === 'song'
                ? CREDIT_COSTS.song
                : kind === 'video' || kind === 'animate'
                  ? videoCredits(model, duration)
                  : CREDIT_COSTS.hailuo
  return discount ? discountedCredits(cost) : cost
}
