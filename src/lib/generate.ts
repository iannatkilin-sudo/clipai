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
  status?: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'ERROR'
  request_id?: string
  model?: string
  status_url?: string
  response_url?: string
  detail?: string
  resultKind: 'image' | 'video' | 'audio' | 'storyboard'
  frames?: { url: string; caption: string; seed?: number | null }[]
  error?: string
}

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

export function costForMode(mode: string, model?: string, duration?: string) {
  if (mode === 't2i') return CREDIT_COSTS.image
  if (mode === 'voice') return CREDIT_COSTS.voice
  if (mode === 'storyboard') return CREDIT_COSTS.storyboard
  if (mode === 'i2v' || mode === 't2v' || mode === 'short' || mode === 'animate') return videoCredits(model, duration)
  return CREDIT_COSTS.hailuo
}

async function postGenerate(payload: Record<string, unknown>, token: string) {
  const response = await fetch('/api/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })
  const body = (await response.json()) as GenerateResponse
  if (!response.ok) throw new Error(body.detail || body.error || 'Generation failed')
  return body
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

export async function requestGeneration(payload: Record<string, unknown>, onQueue?: () => void) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Sign in to generate.')

  const kind = String(payload.kind || '')
  const isVideo = kind === 'video' || kind === 'animate'
  let body = await postGenerate(isVideo ? { ...payload, action: 'submit' } : payload, token)

  if (
    isVideo &&
    (String(body.status || '').toUpperCase() === 'IN_QUEUE' || String(body.status || '').toUpperCase() === 'IN_PROGRESS') &&
    body.request_id &&
    body.model &&
    body.status_url &&
    body.response_url
  ) {
    onQueue?.()
    const started = Date.now()
    while (Date.now() - started < 180000) {
      await wait(3000)
      body = await postGenerate(
        {
          ...payload,
          action: 'status',
          request_id: body.request_id,
          falModel: body.model,
          status_url: body.status_url,
          response_url: body.response_url,
        },
        token,
      )
      const pollStatus = String(body.status || '').toUpperCase()
      if (pollStatus === 'COMPLETED' && body.url) return body
      if (pollStatus === 'ERROR') throw new Error(body.error || body.detail || 'Generation failed')
      if (
        (pollStatus === 'IN_QUEUE' || pollStatus === 'IN_PROGRESS') &&
        body.request_id &&
        body.model &&
        body.status_url &&
        body.response_url
      ) {
        continue
      }
      throw new Error(body.detail || body.error || 'Generation failed')
    }
    throw new Error('Video rendering timed out after 3 minutes')
  }

  if (!body.url && !(body.frames && body.frames.length > 0)) {
    throw new Error(body.detail || body.error || 'Generation failed')
  }
  return body
}

export function downloadUrl(url: string) {
  return `/api/download?url=${encodeURIComponent(url)}`
}
