import { costFor, type GenerateKind } from './costs.js'
import { audioUrl, falSubscribe, imageUrl, resolveFalImageUrl, videoUrl } from './fal.js'

type Aspect = '16:9' | '9:16' | '1:1'

type GenerateBody = {
  kind?: GenerateKind
  model?: string
  prompt?: string
  aspect?: Aspect
  duration?: '5s' | '10s'
  seed?: number | null
  imageUrl?: string
  lang?: 'ru' | 'en'
  frames?: { prompt: string; seed?: number | null }[]
}

const IMAGE_MODEL = 'fal-ai/flux/schnell'
const VIDEO_T2V_MODEL = 'fal-ai/kling-video/v1.6/standard/text-to-video'
const VIDEO_I2V_PRO_MODEL = 'fal-ai/kling-video/v1.6/pro/image-to-video'
const LIVE_PORTRAIT_MODEL = 'fal-ai/live-portrait'
const LIVE_PORTRAIT_DRIVER = 'https://storage.googleapis.com/falserverless/model_tests/live-portrait/liveportrait-example.mp4'
const FACE_NEGATIVE_PROMPT = 'face distortion, changing facial features, different person, morphing, deformed eyes, unnatural teeth, blurry face'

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

async function generatePortrait(prompt: string, image: string, model?: string) {
  const imageUrlValue = await resolveFalImageUrl(image)
  if (model === 'live-portrait') {
    const result = await falSubscribe(
      LIVE_PORTRAIT_MODEL,
      {
        image_url: imageUrlValue,
        video_url: LIVE_PORTRAIT_DRIVER,
        flag_pasteback: true,
        flag_stitching: true,
        flag_relative: true,
        flag_do_crop: true,
      },
      180000,
    )
    const url = videoUrl(result)
    if (!url) throw new Error('Fal did not return a video URL')
    return { url }
  }

  const result = await falSubscribe(
    VIDEO_I2V_PRO_MODEL,
    {
      prompt: prompt || 'Keep the same person and facial features, with a gentle natural blink and a slight head turn.',
      image_url: imageUrlValue,
      duration: '5',
      cfg_scale: 0.85,
      negative_prompt: FACE_NEGATIVE_PROMPT,
    },
    240000,
  )
  const url = videoUrl(result)
  if (!url) throw new Error('Fal did not return a video URL')
  return { url }
}

async function generateVideo(prompt: string, aspect: Aspect) {

  const result = await falSubscribe(
    VIDEO_T2V_MODEL,
    {
      prompt,
      duration: '5',
      aspect_ratio: aspect,
    },
    240000,
  )
  const url = videoUrl(result)
  if (!url) throw new Error('Fal did not return a video URL')
  return { url }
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
    const model = body.model
    const portrait = model === 'live-portrait' ? 'live-portrait' : 'kling-pro'
    const lang = body.lang === 'en' ? 'en' : 'ru'
    if (!kind || !['image', 'video', 'voice', 'storyboard', 'animate'].includes(kind)) {
      return json(400, { error: 'Unknown generation kind' })
    }
    const imageToVideo = kind === 'animate' || ((kind === 'video') && Boolean(body.imageUrl))
    if (!prompt && !(imageToVideo && portrait === 'live-portrait')) return json(400, { error: 'Prompt is required' })
    if (kind === 'animate' && !body.imageUrl) {
      return json(400, { error: 'Image is required for image-to-video' })
    }

    const cost = costFor(kind, imageToVideo ? portrait : undefined)
    if (user.credits < cost) return json(402, { error: `Not enough credits. Generation needs ${cost}.` })

    if (kind === 'image') {
      const image = await generateImage(prompt, aspect, body.seed)
      return json(200, { kind, cost, url: image.url, seed: image.seed, resultKind: 'image' })
    }

    if (kind === 'storyboard') {
      const prompts = body.frames?.length === 3 ? body.frames.map((frame) => frame.prompt) : scenePrompts(prompt, lang)
      const frames = []
      for (const [index, framePrompt] of prompts.entries()) {
        const seed = body.frames?.[index]?.seed ?? body.seed
        const image = await generateImage(framePrompt, aspect, seed)
        frames.push({ url: image.url, caption: framePrompt, seed: image.seed })
      }
      return json(200, { kind, cost, frames, url: frames[0]?.url, resultKind: 'storyboard' })
    }

    if (kind === 'voice') {
      const audio = await generateVoice(prompt)
      return json(200, { kind, cost, url: audio.url, resultKind: 'audio' })
    }

    if (kind === 'video' && !body.imageUrl) {
      const video = await generateVideo(prompt, aspect)
      return json(200, { kind, cost, url: video.url, resultKind: 'video' })
    }

    if (!body.imageUrl) return json(400, { error: 'Image is required for image-to-video' })
    const video = await generatePortrait(prompt, body.imageUrl, portrait)
    return json(200, { kind, cost, url: video.url, resultKind: 'video' })
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'Generation failed'
    const status = message.includes('Sign in') ? 401 : 500
    return json(status, { error: message })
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
