export const API_URL = 'https://158-220-122-117.sslip.io'

export type AnalyzePayload = {
  url: string
  language: string
  keywords: string
  aspect_ratio: string
  subtitle_style: string
}

export type RenderClipPayload = {
  id: string
  start: number
  end: number
  title: string
  aspect_ratio: string
  crop_mode: string
  watermark: boolean
  subtitles: unknown[]
}

export type BackendClip = {
  id?: string
  start?: number
  end?: number
  start_time?: number
  end_time?: number
  title?: string
  score?: number
  virality?: number
  virality_score?: number
  reason?: string
  hashtags?: string[]
  thumbnail_url?: string
  video_url?: string
  aspect_ratio?: string
}

export type JobStatus = {
  status: string
  progress?: number
  clips?: BackendClip[]
  items?: BackendClip[]
  results?: BackendClip[]
  duration?: number
  error?: string
  detail?: string
}

export type RenderResponse = JobStatus & {
  job_id?: string
}

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & { detail?: unknown; error?: string }
  if (!response.ok) {
    const detail = data.detail
    const message =
      typeof detail === 'string'
        ? detail
        : data.error || `Request failed (${response.status})`
    throw new Error(message)
  }
  return data
}

export function mediaUrl(path?: string | null) {
  if (!path) return ''
  if (/^https?:\/\//i.test(path)) return path
  return `${API_URL}${path.startsWith('/') ? path : `/${path}`}`
}

export function clipList(payload: JobStatus | RenderResponse | null | undefined) {
  if (!payload) return []
  if (Array.isArray(payload.clips) && payload.clips.length > 0) return payload.clips
  if (Array.isArray(payload.items) && payload.items.length > 0) return payload.items
  if (Array.isArray(payload.results) && payload.results.length > 0) return payload.results
  return payload.clips || payload.items || payload.results || []
}

export async function startAnalyze(payload: AnalyzePayload) {
  const response = await fetch(`${API_URL}/api/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await readJson<{ job_id?: string }>(response)
  if (!data.job_id) throw new Error('Analyze did not return job_id')
  return data.job_id
}

export async function getJobStatus(jobId: string) {
  const response = await fetch(`${API_URL}/api/status/${encodeURIComponent(jobId)}`)
  return readJson<JobStatus>(response)
}

export async function renderClips(jobId: string, clips: RenderClipPayload[]) {
  const response = await fetch(`${API_URL}/api/render`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ job_id: jobId, clips }),
  })
  return readJson<RenderResponse>(response)
}

export function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = window.setTimeout(() => resolve(), ms)
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true },
    )
  })
}

export function isAbortError(caught: unknown) {
  return caught instanceof DOMException && caught.name === 'AbortError'
}
