import { costFor, durationSeconds, type GenerateKind } from './costs.js'
import {
  audioUrl,
  falErrorDetail,
  fallbackQueueUrls,
  falQueueGet,
  falSubmit,
  falSubscribe,
  imageUrl,
  parseFalJson,
  resolveFalImageUrl,
  videoUrl,
} from './fal.js'

type Aspect = '16:9' | '9:16' | '1:1'

type GenerateBody = {
  action?: 'submit' | 'status'
  kind?: GenerateKind
  model?: string
  falModel?: string
  request_id?: string
  status_url?: string
  response_url?: string
  prompt?: string
  aspect?: Aspect | 'auto'
  duration?: '5s' | '6s' | '8s' | '10s' | '5' | '6' | '8' | '10'
  seed?: number | null
  imageUrl?: string
  faceRestore?: boolean
  faceLock?: boolean
  endFrameLock?: boolean
  discount?: boolean
  lang?: 'ru' | 'en'
  frames?: { prompt: string; seed?: number | null }[]
}

const QUEUE_MODELS = new Set([
  'fal-ai/codeformer',
  'fal-ai/live-portrait',
  'fal-ai/minimax/hailuo-2.3-fast/standard/image-to-video',
  'fal-ai/minimax/hailuo-2.3-fast/standard/text-to-video',
  'fal-ai/minimax/hailuo-2.3/standard/text-to-video',
  'fal-ai/minimax/hailuo-02-fast/image-to-video',
  'fal-ai/minimax/hailuo-02/standard/image-to-video',
  'fal-ai/minimax/hailuo-02/standard/text-to-video',
  'fal-ai/kling-video/v2.6/pro/image-to-video',
  'fal-ai/kling-video/v2.6/pro/text-to-video',
  'fal-ai/kling-video/v3/pro/image-to-video',
  'fal-ai/kling-video/v3/pro/text-to-video',
  'fal-ai/kling-video/v2.1/pro/image-to-video',
  'fal-ai/kling-video/v2.1/pro/text-to-video',
  'fal-ai/kling-video/v2.1/master/text-to-video',
  'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
  'fal-ai/kling-video/v2.5-turbo/pro/text-to-video',
])

const IMAGE_MODEL = 'fal-ai/flux/schnell'
const LIVE_PORTRAIT_MODEL = 'fal-ai/live-portrait'
const LIVE_PORTRAIT_DRIVER = 'https://storage.googleapis.com/falserverless/model_tests/live-portrait/liveportrait-example.mp4'
const LIVE_PORTRAIT_FALLBACK_MODEL = 'fal-ai/minimax/hailuo-02-fast/image-to-video'
const HAILUO_I2V_MODEL = 'fal-ai/minimax/hailuo-2.3-fast/standard/image-to-video'
const HAILUO_T2V_MODEL = 'fal-ai/minimax/hailuo-2.3-fast/standard/text-to-video'
const HAILUO_T2V_FALLBACK_MODEL = 'fal-ai/minimax/hailuo-2.3/standard/text-to-video'
const KLING_PRO_I2V_MODEL = 'fal-ai/kling-video/v2.6/pro/image-to-video'
const KLING_PRO_T2V_MODEL = 'fal-ai/kling-video/v2.6/pro/text-to-video'
const FACE_LOCK_PROMPT =
  'Do not alter facial geometry, jawline, teeth, eyes, nose, or identity. Preserve the exact face from the source photo.'
const END_FRAME_PROMPT = 'smoothly returning to the exact initial pose and appearance at the end'

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function imageSize(aspect: Aspect) {
  if (aspect === '9:16') return 'portrait_16_9'
  if (aspect === '1:1') return 'square_hd'
  return 'landscape_16_9'
}

function bearer(request: Request) {
  const header = request.headers.get('authorization') || ''
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
}

async function requireUser(request: Request) {
  const token = bearer(request)
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!token) throw new Error('Sign in to generate.')
  if (!supabaseUrl || !anon) throw new Error('Supabase is not configured')

  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: anon },
  })
  const user = (await userResponse.json()) as { id?: string; email?: string; message?: string }
  if (!userResponse.ok || !user.id) throw new Error(user.message || 'Sign in to generate.')

  const profileResponse = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=id,credits`,
    { headers: { Authorization: `Bearer ${token}`, apikey: anon } },
  )
  const profiles = (await profileResponse.json()) as { credits?: number; message?: string }[] | { message?: string }
  if (!profileResponse.ok) {
    const message = !Array.isArray(profiles) ? profiles.message : 'Could not read profile credits'
    throw new Error(message || 'Could not read profile credits')
  }
  const credits = Array.isArray(profiles) ? Number(profiles[0]?.credits ?? 0) : 0
  return { id: user.id, email: user.email || '', credits: Number.isFinite(credits) ? credits : 0 }
}

function scenePrompts(idea: string, lang: 'ru' | 'en') {
  const clean = idea.trim()
  if (lang === 'ru') {
    return [
      `Сцена 1, хук: ${clean}. Крупный кинематографичный кадр, контровой свет, единый герой и стиль.`,
      `Сцена 2, развитие: ${clean}. Деталь продукта или движения, тёплый практический свет, тот же герой и палитра.`,
      `Сцена 3, финал: ${clean}. Общий план, спокойная концовка, тот же герой и цветовая гамма.`,
    ]
  }
  return [
    `Scene 1 hook: ${clean}. Cinematic close shot, rim light, same hero and visual style.`,
    `Scene 2 build: ${clean}. Product or motion detail, warm practical light, same hero and palette.`,
    `Scene 3 close: ${clean}. Wide final frame, calm ending, same hero and color grade.`,
  ]
}

async function generateImage(prompt: string, aspect: Aspect, seed?: number | null) {
  const input: Record<string, unknown> = {
    prompt,
    image_size: imageSize(aspect),
    num_images: 1,
  }
  if (typeof seed === 'number') input.seed = seed
  const result = await falSubscribe(IMAGE_MODEL, input, 90000)
  const url = imageUrl(result)
  if (!url) throw new Error('Fal did not return an image URL')
  return { url, seed: result.seed ?? seed ?? null }
}

function videoModel(model?: string, imageToVideo = false) {
  if (model === 'kling-pro' || model === 'kling-v3' || model === 'kling') return 'kling-pro'
  if (imageToVideo && model === 'live-portrait') return 'live-portrait'
  if (model === 'live-portrait') return 'hailuo'
  return 'hailuo'
}

function hailuoDuration(seconds: number) {
  return seconds >= 10 ? '10' : '6'
}

function lockedPrompt(prompt: string, faceLock: boolean) {
  if (!faceLock) return prompt
  if (prompt.includes(FACE_LOCK_PROMPT)) return prompt
  return `${prompt}. ${FACE_LOCK_PROMPT}`
}

function endFramePrompt(prompt: string, endFrameLock: boolean) {
  if (!endFrameLock) return prompt
  if (prompt.includes(END_FRAME_PROMPT)) return prompt
  return `${prompt}. ${END_FRAME_PROMPT}`
}

async function submitHailuo(model: string, input: Record<string, unknown>, seconds: number) {
  return falSubmit(model, { ...input, duration: hailuoDuration(seconds), prompt_optimizer: false })
}

function falSubmitStatus(caught: unknown) {
  if (caught && typeof caught === 'object' && 'status' in caught) return Number((caught as { status?: number }).status) || 0
  return 0
}

function isFalEndpointUnavailable(caught: unknown) {
  const status = falSubmitStatus(caught)
  const message = caught instanceof Error ? caught.message : String(caught)
  return status === 404 || status === 422 || /deprecated|no longer available|not found/i.test(message)
}

async function submitHailuoTextToVideo(prompt: string, seconds: number) {
  try {
    return await submitHailuo(HAILUO_T2V_MODEL, { prompt }, seconds)
  } catch (caught) {
    if (!isFalEndpointUnavailable(caught)) throw caught
    return submitHailuo(HAILUO_T2V_FALLBACK_MODEL, { prompt }, seconds)
  }
}

async function submitVideoJob(
  prompt: string,
  aspect: Aspect | 'auto',
  model: string | undefined,
  seconds: number,
  image?: string,
  faceLock = true,
  endFrameLock = false,
) {
  const motionPrompt = endFramePrompt(
    lockedPrompt(
      prompt || 'Keep the same person and facial features, with a gentle natural blink and a slight head turn.',
      faceLock,
    ),
    endFrameLock,
  )
  if (image) {
    const imageUrlValue = image.startsWith('http') ? image : await resolveFalImageUrl(image)
    const selected = videoModel(model, true)
    if (selected === 'live-portrait') {
      try {
        return await falSubmit(LIVE_PORTRAIT_MODEL, {
          image_url: imageUrlValue,
          video_url: LIVE_PORTRAIT_DRIVER,
          flag_pasteback: true,
          flag_stitching: true,
          flag_relative: true,
          flag_do_crop: true,
        })
      } catch (caught) {
        if (!isFalEndpointUnavailable(caught)) throw caught
        return submitHailuo(
          LIVE_PORTRAIT_FALLBACK_MODEL,
          {
            prompt: motionPrompt,
            image_url: imageUrlValue,
          },
          6,
        )
      }
    }
    if (selected === 'kling-pro') {
      return falSubmit(KLING_PRO_I2V_MODEL, {
        prompt: motionPrompt,
        start_image_url: imageUrlValue,
        duration: '5',
        generate_audio: false,
        ...(endFrameLock ? { end_image_url: imageUrlValue } : {}),
      })
    }
    return submitHailuo(
      HAILUO_I2V_MODEL,
      {
        prompt: motionPrompt,
        image_url: imageUrlValue,
      },
      seconds,
    )
  }

  const selected = videoModel(model)
  const textPrompt = lockedPrompt(prompt, faceLock)
  if (selected === 'kling-pro') {
    return falSubmit(KLING_PRO_T2V_MODEL, {
      prompt: textPrompt,
      duration: '5',
      aspect_ratio: aspect === 'auto' ? '16:9' : aspect,
      generate_audio: false,
    })
  }

  return submitHailuoTextToVideo(textPrompt, seconds)
}

function queuePayload(
  kind: GenerateKind,
  cost: number,
  queued: { request_id: string; model: string; status_url: string; response_url: string },
) {
  return {
    kind,
    cost,
    status: 'IN_QUEUE',
    request_id: queued.request_id,
    model: queued.model,
    status_url: queued.status_url,
    response_url: queued.response_url,
    resultKind: 'video' as const,
  }
}

async function generateVoice(prompt: string) {
  try {
    const result = await falSubscribe('fal-ai/kokoro/american-english', { prompt, voice: 'af_heart' }, 90000)
    const url = audioUrl(result)
    if (url) return { url }
  } catch {
    // Fall through to F5-TTS with a public reference clip.
  }
  const result = await falSubscribe(
    'fal-ai/f5-tts',
    {
      gen_text: prompt,
      ref_audio_url: 'https://storage.googleapis.com/falserverless/example_inputs/reference_audio.wav',
      model_type: 'F5-TTS',
    },
    90000,
  )
  const url = audioUrl(result)
  if (!url) throw new Error('Fal did not return an audio URL')
  return { url }
}

export async function handleGenerate(request: Request) {
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed' })

  try {
    const user = await requireUser(request)
    const body = (await request.json()) as GenerateBody
    const kind = body.kind
    const prompt = body.prompt?.trim() || ''
    const aspect = body.aspect || '16:9'
    const imageAspect: Aspect = aspect === '9:16' || aspect === '1:1' ? aspect : '16:9'
    const model = body.model
    const imageToVideo = kind === 'animate' || (kind === 'video' && Boolean(body.imageUrl))
    const selectedVideoModel = videoModel(model, imageToVideo)
    const lang = body.lang === 'en' ? 'en' : 'ru'
    const action = body.action === 'status' ? 'status' : 'submit'
    if (!kind || !['image', 'video', 'voice', 'storyboard', 'animate'].includes(kind)) {
      return json(400, { error: 'Unknown generation kind' })
    }

    const seconds = durationSeconds(body.duration)
    const faceLock = body.faceLock !== false
    const endFrameLock = body.endFrameLock === true
    const cost = costFor(
      kind,
      kind === 'video' || kind === 'animate' ? selectedVideoModel : undefined,
      body.duration || '6',
      Boolean(body.discount),
    )
    if (user.credits < cost) return json(402, { error: `Not enough credits. Generation needs ${cost}.` })

    if (action === 'status') {
      const requestId = body.request_id?.trim() || ''
      const falModel = body.falModel?.trim() || ''
      const fallback = requestId && falModel ? fallbackQueueUrls(falModel, requestId) : { status_url: '', response_url: '' }
      const statusUrl = body.status_url?.trim() || fallback.status_url
      const responseUrl = body.response_url?.trim() || fallback.response_url
      if (!requestId || !/^[A-Za-z0-9_-]+$/.test(requestId)) return json(400, { error: 'request_id is required' })
      if (!QUEUE_MODELS.has(falModel)) return json(400, { error: 'Unknown Fal model' })
      if (!statusUrl || !responseUrl) return json(400, { error: 'status_url and response_url are required' })

      const statusRes = await falQueueGet(statusUrl)
      if (!statusRes.ok) {
        return json(200, { kind, cost, status: 'ERROR', error: statusRes.text, resultKind: 'video' })
      }
      const statusData = parseFalJson(statusRes.text)
      const st = String(statusData.status || '').toUpperCase()
      if (st === 'FAILED' || st === 'CANCELLED' || st === 'ERROR') {
        return json(200, {
          kind,
          cost,
          status: 'ERROR',
          error: falErrorDetail(statusData, statusRes.text || `Fal generation failed for ${falModel}`),
          resultKind: 'video',
        })
      }
      if (st !== 'COMPLETED') {
        return json(200, queuePayload(kind, cost, { request_id: requestId, model: falModel, status_url: statusUrl, response_url: responseUrl }))
      }

      const resultRes = await falQueueGet(responseUrl)
      if (!resultRes.ok) {
        return json(200, { kind, cost, status: 'ERROR', error: resultRes.text, resultKind: 'video' })
      }
      const result = parseFalJson(resultRes.text)
      if (falModel === 'fal-ai/codeformer') {
        const restored = imageUrl(result as { images?: { url?: string }[]; image?: { url?: string } })
        if (!restored) {
          return json(200, { kind, cost, status: 'ERROR', error: 'Fal did not return a restored face image', resultKind: 'video' })
        }
        const queued = await submitVideoJob(prompt, aspect, selectedVideoModel, seconds, restored, faceLock, endFrameLock)
        return json(200, queuePayload(kind, cost, queued))
      }

      const video = result.video as { url?: string } | string | undefined
      const data = result.data as { video?: { url?: string } | string } | undefined
      const output = result.output as { video?: { url?: string } | string } | undefined
      const videos = result.videos as { url?: string }[] | undefined
      const url =
        (video && typeof video === 'object' ? video.url : '') ||
        (data?.video && typeof data.video === 'object' ? data.video.url : '') ||
        (output?.video && typeof output.video === 'object' ? output.video.url : '') ||
        videos?.[0]?.url ||
        videoUrl(result as Parameters<typeof videoUrl>[0])
      if (!url) {
        return json(200, { kind, cost, status: 'ERROR', error: 'Fal did not return a video URL', resultKind: 'video' })
      }
      return json(200, { kind, cost, status: 'COMPLETED', url, resultKind: 'video' })
    }

    if (!prompt) return json(400, { error: 'Prompt is required' })
    if (kind === 'animate' && !body.imageUrl) {
      return json(400, { error: 'Image is required for image-to-video' })
    }

    if (kind === 'image') {
      const image = await generateImage(prompt, imageAspect, body.seed)
      return json(200, { kind, cost, url: image.url, seed: image.seed, resultKind: 'image' })
    }

    if (kind === 'storyboard') {
      const prompts = body.frames?.length === 3 ? body.frames.map((frame) => frame.prompt) : scenePrompts(prompt, lang)
      const frames = []
      for (const [index, framePrompt] of prompts.entries()) {
        const seed = body.frames?.[index]?.seed ?? body.seed
        const image = await generateImage(framePrompt, imageAspect, seed)
        frames.push({ url: image.url, caption: framePrompt, seed: image.seed })
      }
      return json(200, { kind, cost, frames, url: frames[0]?.url, resultKind: 'storyboard' })
    }

    if (kind === 'voice') {
      const audio = await generateVoice(prompt)
      return json(200, { kind, cost, url: audio.url, resultKind: 'audio' })
    }

    if (kind === 'video' && !body.imageUrl) {
      const queued = await submitVideoJob(prompt, aspect, selectedVideoModel, seconds, undefined, faceLock, false)
      return json(200, queuePayload(kind, cost, queued))
    }

    if (!body.imageUrl) return json(400, { error: 'Image is required for image-to-video' })
    if (body.faceRestore) {
      const imageUrlValue = await resolveFalImageUrl(body.imageUrl)
      const queued = await falSubmit('fal-ai/codeformer', {
        image_url: imageUrlValue,
        fidelity: 0.7,
        upscale_factor: 2,
        face_upscale: true,
      })
      return json(200, queuePayload(kind, cost, queued))
    }
    const queued = await submitVideoJob(prompt, aspect, selectedVideoModel, seconds, body.imageUrl, faceLock, endFrameLock)
    return json(200, queuePayload(kind, cost, queued))
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'Generation failed'
    const status = message.includes('Sign in') ? 401 : 500
    return json(status, { error: message, detail: message })
  }
}

export async function handleDownload(request: Request) {
  const url = new URL(request.url).searchParams.get('url') || ''
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return json(400, { error: 'Invalid download URL' })
  }
  const allowed = parsed.hostname.endsWith('fal.media') || parsed.hostname.endsWith('fal.run') || parsed.hostname.endsWith('fal.ai')
  if (!allowed) return json(400, { error: 'Download host is not allowed' })
  let file = await fetch(parsed)
  if (!file.ok || !file.body) {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    file = await fetch(parsed)
  }
  if (!file.ok || !file.body) return json(502, { error: 'Could not download the generated file' })
  return new Response(file.body, {
    status: 200,
    headers: {
      'Content-Type': file.headers.get('content-type') || 'application/octet-stream',
      'Content-Disposition': 'attachment',
    },
  })
}
