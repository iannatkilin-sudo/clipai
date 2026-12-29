import { supabase } from './supabase'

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

export type GenerateResponse = {
  kind: GenerateKind
  cost: number
  url?: string
  seed?: number | null
  resultKind: 'image' | 'video' | 'audio' | 'storyboard'
  frames?: { url: string; caption: string; seed?: number | null }[]
  error?: string
}

export function costForMode(mode: string, model?: string) {
  if (mode === 't2i') return CREDIT_COSTS.image
  if (mode === 'voice') return CREDIT_COSTS.voice
  if (mode === 'storyboard') return CREDIT_COSTS.storyboard
  if ((mode === 'i2v' || mode === 'animate') && model === 'live-portrait') return CREDIT_COSTS.livePortrait
  if (model === 'hailuo' || model === 'seedance' || model === 'veo-fast' || model === 'veo') return CREDIT_COSTS.hailuo
  if (model === 'kling-pro' || model === 'kling-v3' || model === 'kling') return CREDIT_COSTS.klingPro
  return CREDIT_COSTS.hailuo
}

export async function requestGeneration(payload: Record<string, unknown>) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Sign in to generate.')

  const response = await fetch('/api/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })
  const body = (await response.json()) as GenerateResponse
  if (!response.ok) throw new Error(body.error || 'Generation failed')
  if (!body.url && !(body.frames && body.frames.length > 0)) {
    throw new Error(body.error || 'Generation failed')
  }
  return body
}

export function downloadUrl(url: string) {
  return `/api/download?url=${encodeURIComponent(url)}`
}
