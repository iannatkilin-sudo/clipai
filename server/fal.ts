type FalFile = {
  url?: string
}

type FalResult = {
  images?: FalFile[]
  image?: FalFile
  video?: FalFile | string
  videos?: FalFile[]
  output?: { video?: FalFile | string; url?: string }
  data?: { video?: FalFile | string; url?: string }
  url?: string
  audio?: FalFile
  audio_url?: FalFile | string
  seed?: number
}

type QueueSubmit = {
  request_id?: string
  status_url?: string
  response_url?: string
  detail?: string
  error?: string
}

function falKey() {
  const key = process.env.FAL_KEY
  if (!key) throw new Error('FAL_KEY is not configured')
  return key
}

function authHeaders() {
  return {
    Authorization: `Key ${falKey()}`,
    'Content-Type': 'application/json',
  }
}

export function falQueueBase(model: string) {
  const parts = model.split('/').filter(Boolean)
  if (parts.length >= 2) return `${parts[0]}/${parts[1]}`
  return parts[0] || model
}

export function fallbackQueueUrls(model: string, requestId: string) {
  const base = falQueueBase(model)
  return {
    status_url: `https://queue.fal.run/${base}/requests/${requestId}/status`,
    response_url: `https://queue.fal.run/${base}/requests/${requestId}`,
  }
}

async function readJson(response: Response) {
  const text = await response.text()
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    return { error: text || `Fal request failed with ${response.status}` }
  }
}

export function falErrorDetail(payload: Record<string, unknown>, fallback: string) {
  const detail = payload.detail
  if (typeof detail === 'string' && detail) return detail
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object' && 'msg' in item) return String((item as { msg?: unknown }).msg || '')
        return ''
      })
      .filter(Boolean)
    if (messages.length) return messages.join('; ')
    return JSON.stringify(detail)
  }
  if (detail && typeof detail === 'object') return JSON.stringify(detail)
  if (typeof payload.error === 'string' && payload.error) return payload.error
  if (typeof payload.message === 'string' && payload.message) return payload.message
  return fallback
}

function errorMessage(payload: Record<string, unknown>, fallback: string) {
  return falErrorDetail(payload, fallback)
}

export function assertFalQueueUrl(url: string) {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Invalid Fal queue URL')
  }
  const allowed = parsed.protocol === 'https:' && (parsed.hostname === 'queue.fal.run' || parsed.hostname.endsWith('.fal.run'))
  if (!allowed) throw new Error('Fal queue URL is not allowed')
  return parsed.toString()
}

export async function falSubmit(model: string, input: Record<string, unknown>) {
  const submit = await fetch(`https://queue.fal.run/${model}`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  })
  const submitted = (await readJson(submit)) as QueueSubmit
  if (!submit.ok || !submitted.request_id) {
    const error = new Error(errorMessage(submitted as Record<string, unknown>, `Fal submit failed for ${model}`)) as Error & {
      status?: number
    }
    error.status = submit.status
    throw error
  }
  const fallback = fallbackQueueUrls(model, submitted.request_id)
  return {
    request_id: submitted.request_id,
    model,
    status_url: submitted.status_url || fallback.status_url,
    response_url: submitted.response_url || fallback.response_url,
  }
}

export async function falQueueGet(url: string) {
  const response = await fetch(assertFalQueueUrl(url), {
    method: 'GET',
    headers: {
      Authorization: `Key ${falKey()}`,
    },
  })
  const text = await response.text()
  return { ok: response.ok, status: response.status, text }
}

export function parseFalJson(text: string) {
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    return { error: text || 'Fal returned an empty response' }
  }
}

export async function falSubscribe(model: string, input: Record<string, unknown>, timeoutMs = 240000) {
  const submit = await fetch(`https://queue.fal.run/${model}`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  })
  const submitted = (await readJson(submit)) as QueueSubmit
  if (!submit.ok || !submitted.status_url || !submitted.response_url) {
    throw new Error(errorMessage(submitted as Record<string, unknown>, `Fal submit failed for ${model}`))
  }

  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const statusResponse = await fetch(submitted.status_url, { headers: authHeaders() })
    const status = await readJson(statusResponse)
    const state = String(status.status || '')
    if (state === 'COMPLETED') {
      const resultResponse = await fetch(submitted.response_url, { headers: authHeaders() })
      const result = (await readJson(resultResponse)) as FalResult
      if (!resultResponse.ok) {
        throw new Error(errorMessage(result as Record<string, unknown>, `Fal result failed for ${model}`))
      }
      return result
    }
    if (state === 'FAILED' || state === 'CANCELLED' || !statusResponse.ok) {
      throw new Error(errorMessage(status, `Fal generation failed for ${model}`))
    }
    await new Promise((resolve) => setTimeout(resolve, 1500))
  }

  throw new Error(`Fal generation timed out for ${model}`)
}

export async function falWithFallback(models: string[], input: Record<string, unknown>, timeoutMs?: number) {
  let lastError = 'Fal generation failed'
  for (const model of models) {
    try {
      const result = await falSubscribe(model, input, timeoutMs)
      return { model, result }
    } catch (caught) {
      lastError = caught instanceof Error ? caught.message : String(caught)
    }
  }
  throw new Error(lastError)
}

export async function resolveFalImageUrl(image: string) {
  if (image.startsWith('https://') || image.startsWith('http://')) return image
  if (!image.startsWith('data:')) throw new Error('Image must be a URL or a base64 data URI')

  const match = image.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) throw new Error('Image data URI is invalid')
  const contentType = match[1] || 'image/jpeg'
  const bytes = Buffer.from(match[2], 'base64')
  const extension = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg'

  try {
    const initiate = await fetch('https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        content_type: contentType,
        file_name: `clipai-upload.${extension}`,
      }),
    })
    const payload = (await readJson(initiate)) as { upload_url?: string; file_url?: string }
    if (!initiate.ok || !payload.upload_url || !payload.file_url) {
      throw new Error(errorMessage(payload as Record<string, unknown>, 'Fal storage upload failed'))
    }
    const uploaded = await fetch(payload.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: bytes,
    })
    if (!uploaded.ok) throw new Error('Fal storage upload failed')
    return payload.file_url
  } catch {
    // Kling and other Fal models also accept inline base64 data URIs.
    return image
  }
}

export function imageUrl(result: FalResult) {
  return result.images?.[0]?.url || result.image?.url || ''
}

function fileUrl(value: FalFile | string | undefined) {
  if (typeof value === 'string') return value
  return value?.url || ''
}

export function videoUrl(result: FalResult) {
  const nested = result.data
  const video = result.video
  const dataVideo = nested?.video
  const outputVideo = result.output?.video
  return (
    (video && typeof video === 'object' ? video.url || '' : '') ||
    (dataVideo && typeof dataVideo === 'object' ? dataVideo.url || '' : '') ||
    (outputVideo && typeof outputVideo === 'object' ? outputVideo.url || '' : '') ||
    result.videos?.[0]?.url ||
    fileUrl(video) ||
    fileUrl(dataVideo) ||
    fileUrl(outputVideo) ||
    (typeof result.output?.url === 'string' ? result.output.url : '') ||
    (typeof nested?.url === 'string' ? nested.url : '') ||
    (typeof result.url === 'string' ? result.url : '')
  )
}

export function audioUrl(result: FalResult) {
  if (typeof result.audio_url === 'string') return result.audio_url
  return result.audio?.url || result.audio_url?.url || ''
}
