type FalFile = {
  url?: string
}

type FalResult = {
  images?: FalFile[]
  video?: FalFile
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

async function readJson(response: Response) {
  const text = await response.text()
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    return { error: text || `Fal request failed with ${response.status}` }
  }
}

function errorMessage(payload: Record<string, unknown>, fallback: string) {
  const detail = payload.detail
  if (typeof detail === 'string' && detail) return detail
  if (typeof payload.error === 'string' && payload.error) return payload.error
  if (typeof payload.message === 'string' && payload.message) return payload.message
  return fallback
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

export function imageUrl(result: FalResult) {
  return result.images?.[0]?.url || ''
}

export function videoUrl(result: FalResult) {
  return result.video?.url || ''
}

export function audioUrl(result: FalResult) {
  if (typeof result.audio_url === 'string') return result.audio_url
  return result.audio?.url || result.audio_url?.url || ''
}
