import { ensureSession } from './supabase'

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

export const VIDEO_POLL_MS = 4000
export const VIDEO_TIMEOUT_MS = 8 * 60 * 1000

export type GenerateKind = 'image' | 'video' | 'voice' | 'storyboard' | 'animate' | 'restore' | 'lipsync' | 'song'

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
  imageUrl?: string
  audioUrl?: string
}

export type QueuedVideoJob = {
  request_id: string
  model: string
  status_url: string
  response_url: string
  cost: number
  prompt: string
  payload: Record<string, unknown>
  startedAt: number
}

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

export function costForMode(mode: string, model?: string, duration?: string, discount = false) {
  const cost =
    mode === 't2i'
      ? CREDIT_COSTS.image
      : mode === 'voice'
        ? CREDIT_COSTS.voice
        : mode === 'storyboard'
          ? CREDIT_COSTS.storyboard
          : mode === 'restore'
            ? CREDIT_COSTS.restore
            : mode === 'lipsync'
              ? CREDIT_COSTS.lipsync
              : mode === 'song'
                ? CREDIT_COSTS.song
                : mode === 'i2v' || mode === 't2v' || mode === 'short' || mode === 'animate'
                  ? videoCredits(model, duration)
                  : CREDIT_COSTS.hailuo
  return discount ? discountedCredits(cost) : cost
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

function queuedJob(body: GenerateResponse, payload: Record<string, unknown>, startedAt: number): QueuedVideoJob | null {
  const status = String(body.status || '').toUpperCase()
  if (
    (status === 'IN_QUEUE' || status === 'IN_PROGRESS') &&
    body.request_id &&
    body.model &&
    body.status_url &&
    body.response_url
  ) {
    return {
      request_id: body.request_id,
      model: body.model,
      status_url: body.status_url,
      response_url: body.response_url,
      cost: body.cost,
      prompt: String(payload.prompt || ''),
      payload: {
        ...payload,
        imageUrl: body.imageUrl || payload.imageUrl,
        audioUrl: body.audioUrl || payload.audioUrl,
      },
      startedAt,
    }
  }
  return null
}

async function pollVideoJob(
  job: QueuedVideoJob,
  token: string,
  onQueue?: (job: QueuedVideoJob) => void,
) {
  let current = job
  onQueue?.(current)
  while (Date.now() - current.startedAt < VIDEO_TIMEOUT_MS) {
    await wait(VIDEO_POLL_MS)
    const body = await postGenerate(
      {
        ...current.payload,
        action: 'status',
        request_id: current.request_id,
        falModel: current.model,
        status_url: current.status_url,
        response_url: current.response_url,
      },
      token,
    )
    const pollStatus = String(body.status || '').toUpperCase()
    if (pollStatus === 'COMPLETED' && body.url) return body
    if (pollStatus === 'ERROR') throw new Error(body.error || body.detail || 'Generation failed')
    const next = queuedJob(body, current.payload, current.startedAt)
    if (next) {
      current = next
      onQueue?.(current)
      continue
    }
    throw new Error(body.detail || body.error || 'Generation failed')
  }
  throw new Error('Video rendering timed out after 8 minutes')
}

export async function requestGeneration(
  payload: Record<string, unknown>,
  onQueue?: (job: QueuedVideoJob) => void,
) {
  const session = await ensureSession()
  const token = session?.access_token
  if (!token) throw new Error('Sign in to generate.')

  const kind = String(payload.kind || '')
  const isVideo = kind === 'video' || kind === 'animate' || kind === 'restore' || kind === 'lipsync' || kind === 'song'
  const body = await postGenerate(isVideo ? { ...payload, action: 'submit' } : payload, token)
  const queued = isVideo ? queuedJob(body, payload, Date.now()) : null
  if (queued) return pollVideoJob(queued, token, onQueue)

  if (!body.url && !(body.frames && body.frames.length > 0)) {
    throw new Error(body.detail || body.error || 'Generation failed')
  }
  return body
}

export async function resumeGeneration(job: QueuedVideoJob, onQueue?: (job: QueuedVideoJob) => void) {
  const session = await ensureSession()
  const token = session?.access_token
  if (!token) throw new Error('Sign in to generate.')
  return pollVideoJob(job, token, onQueue)
}

export function downloadUrl(url: string) {
  return `/api/download?url=${encodeURIComponent(url)}`
}
