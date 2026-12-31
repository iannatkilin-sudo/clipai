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
  colorize?: boolean
  discount?: boolean
  lang?: 'ru' | 'en'
  occasion?: string
  recipientName?: string
  audioUrl?: string
  frames?: { prompt: string; seed?: number | null }[]
}

const QUEUE_MODELS = new Set([
  'fal-ai/codeformer',
  'fal-ai/gfpgan',
  'fal-ai/ddcolor',
  'fal-ai/sadtalker',
  'fal-ai/minimax-music',
  'fal-ai/minimax-music/v2',
  'minimax/h3/image-to-video',
  'fal-ai/minimax/h3/image-to-video',
  'minimax/h3-max/lip-sync/image-to-video',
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
const H3_I2V_MODELS = ['minimax/h3/image-to-video', 'fal-ai/minimax/h3/image-to-video']
const GFPGAN_MODEL = 'fal-ai/gfpgan'
const DDCOLOR_MODEL = 'fal-ai/ddcolor'
const SADTALKER_MODEL = 'fal-ai/sadtalker'
const H3_LIPSYNC_MODEL = 'minimax/h3-max/lip-sync/image-to-video'
const MUSIC_MODELS = ['fal-ai/minimax-music/v2', 'fal-ai/minimax-music']
const MUSIC_REFERENCE_AUDIO = 'https://storage.googleapis.com/falserverless/example_inputs/reference_audio.wav'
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
  const supabaseUrl =
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    'https://mlivogwfqvlfqjfnrnba.supabase.co'
  const anon =
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    'sb_publishable_-HaBQTH8tKRYJ1PGfdZ0_Q_cCfzTNSr'
  if (!token) throw new Error('Sign in to generate.')
  if (!supabaseUrl || !anon) throw new Error('Supabase is not configured')

  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: anon },
  })
  const user = (await userResponse.json()) as { id?: string; email?: string; message?: string }
  if (!userResponse.ok || !user.id) throw new Error(user.message || 'Sign in to generate.')

  const profileResponse = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=id,email,minutes_balance,credits,plan`,
    { headers: { Authorization: `Bearer ${token}`, apikey: anon } },
  )
  let profiles = (await profileResponse.json()) as
    | { minutes_balance?: number; credits?: number; message?: string }[]
    | { message?: string }
  if (!profileResponse.ok) {
    const retry = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=id,credits`,
      { headers: { Authorization: `Bearer ${token}`, apikey: anon } },
    )
    profiles = (await retry.json()) as { credits?: number; message?: string }[] | { message?: string }
    if (!retry.ok) {
      const message = !Array.isArray(profiles) ? profiles.message : 'Could not read profile minutes'
      throw new Error(message || 'Could not read profile minutes')
    }
  }
  const row = Array.isArray(profiles) ? profiles[0] : undefined
  const credits = Number(row?.minutes_balance ?? row?.credits ?? 0)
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

async function submitFirstAvailable(attempts: { model: string; input: Record<string, unknown> }[]) {
  let lastError = 'Fal submit failed'
  for (const attempt of attempts) {
    try {
      return await falSubmit(attempt.model, attempt.input)
    } catch (caught) {
      lastError = caught instanceof Error ? caught.message : String(caught)
    }
  }
  throw new Error(lastError)
}

function restorePrompt(prompt: string, lang: 'ru' | 'en') {
  if (prompt.trim()) return prompt.trim()
  return lang === 'ru'
    ? 'Оживи восстановленное фото: сохрани лицо и черты, добавь естественное моргание, мягкую улыбку и лёгкое движение.'
    : 'Animate the restored photo: keep the face and features, add a natural blink, a soft smile, and gentle movement.'
}

function songCopy(occasion: string, name: string, lang: 'ru' | 'en') {
  const who = name.trim() || (lang === 'ru' ? 'друг' : 'friend')
  const reason = occasion.trim() || (lang === 'ru' ? 'С праздником' : 'Congratulations')
  return {
    imagePrompt:
      lang === 'ru'
        ? `Яркая 3D-открытка, праздничный свет, объёмные буквы «${reason}, ${who}!», кинематографичный 3D-кадр, без искажённых лиц.`
        : `Bright 3D greeting card, festive light, dimensional lettering "${reason}, ${who}!", cinematic 3D frame, no distorted faces.`,
    stylePrompt:
      lang === 'ru'
        ? 'Тёплая праздничная поп-песня, радостный вокал, яркий припев, поздравительная открытка'
        : 'Warm festive pop song, joyful vocals, bright chorus, greeting-card celebration',
    lyrics:
      lang === 'ru'
        ? `[verse]\n${reason}\nЭто день для тебя, ${who}\nПусть сбудутся мечты\n[chorus]\n${reason}, ${who}!\nС праздником и теплом\nПусть рядом будут близкие\nИ радость в каждый дом`
        : `[verse]\n${reason}\nThis day is yours, ${who}\nMay every wish come true\n[chorus]\n${reason}, ${who}!\nA song of joy for you\nMay loved ones gather near\nAnd happiness stay here`,
  }
}

async function submitRestoreAnimation(image: string, prompt: string, lang: 'ru' | 'en') {
  const motionPrompt = restorePrompt(prompt, lang)
  try {
    return await falSubmit(HAILUO_I2V_MODEL, {
      prompt: motionPrompt,
      image_url: image,
      duration: '6',
      prompt_optimizer: false,
    })
  } catch {
    return submitFirstAvailable(
      H3_I2V_MODELS.map((model) => ({
        model,
        input: { prompt: motionPrompt, image_url: image, duration: 6, resolution: '768P' },
      })),
    )
  }
}

async function submitTalkingPhoto(image: string, audio: string) {
  try {
    return await falSubmit(SADTALKER_MODEL, {
      source_image_url: image,
      driven_audio_url: audio,
      preprocess: 'full',
      still_mode: true,
      face_enhancer: 'gfpgan',
    })
  } catch {
    return falSubmit(H3_LIPSYNC_MODEL, {
      image_url: image,
      audio_url: audio,
      resolution: '768P',
      enable_transcription: true,
    })
  }
}

async function submitMusic(stylePrompt: string, lyrics: string) {
  try {
    return await falSubmit(MUSIC_MODELS[0], {
      prompt: stylePrompt.slice(0, 300),
      lyrics_prompt: lyrics,
    })
  } catch {
    return falSubmit(MUSIC_MODELS[1], {
      prompt: `##\n${lyrics}\n##`.slice(0, 600),
      reference_audio_url: MUSIC_REFERENCE_AUDIO,
    })
  }
}

async function submitSongVideo(image: string, audio: string, prompt: string) {
  try {
    return await submitFirstAvailable(
      H3_I2V_MODELS.map((model) => ({
        model,
        input: {
          prompt,
          image_url: image,
          duration: 6,
          resolution: '768P',
          target_audio_url: audio,
        },
      })),
    )
  } catch {
    return falSubmit(HAILUO_I2V_MODEL, {
      prompt,
      image_url: image,
      duration: '6',
      prompt_optimizer: false,
    })
  }
}

function queuePayload(
  kind: GenerateKind,
  cost: number,
  queued: { request_id: string; model: string; status_url: string; response_url: string },
  extra?: Record<string, unknown>,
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
    ...extra,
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
    if (!kind || !['image', 'video', 'voice', 'storyboard', 'animate', 'restore', 'lipsync', 'song'].includes(kind)) {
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
      if (falModel === 'fal-ai/codeformer' || falModel === GFPGAN_MODEL) {
        const restored = imageUrl(result as { images?: { url?: string }[]; image?: { url?: string } })
        if (!restored) {
          return json(200, { kind, cost, status: 'ERROR', error: 'Fal did not return a restored face image', resultKind: 'video' })
        }
        if (kind === 'restore' && body.colorize) {
          const queued = await falSubmit(DDCOLOR_MODEL, { image_url: restored })
          return json(200, queuePayload(kind, cost, queued, { imageUrl: restored }))
        }
        if (kind === 'restore') {
          const queued = await submitRestoreAnimation(restored, prompt, lang)
          return json(200, queuePayload(kind, cost, queued, { imageUrl: restored }))
        }
        const queued = await submitVideoJob(prompt, aspect, selectedVideoModel, seconds, restored, faceLock, endFrameLock)
        return json(200, queuePayload(kind, cost, queued))
      }

      if (falModel === DDCOLOR_MODEL) {
        const colored = imageUrl(result as { images?: { url?: string }[]; image?: { url?: string } })
        if (!colored) {
          return json(200, { kind, cost, status: 'ERROR', error: 'Fal did not return a colorized image', resultKind: 'video' })
        }
        const queued = await submitRestoreAnimation(colored, prompt, lang)
        return json(200, queuePayload(kind, cost, queued, { imageUrl: colored }))
      }

      if (falModel === 'fal-ai/minimax-music' || falModel === 'fal-ai/minimax-music/v2') {
        const songUrl =
          audioUrl(result as Parameters<typeof audioUrl>[0]) ||
          (typeof result.audio_file === 'object' && result.audio_file && 'url' in result.audio_file
            ? String((result.audio_file as { url?: string }).url || '')
            : '')
        const cardImage = body.imageUrl?.trim() || ''
        if (!songUrl || !cardImage) {
          return json(200, { kind, cost, status: 'ERROR', error: 'Fal did not return the song or greeting card image', resultKind: 'video' })
        }
        const queued = await submitSongVideo(cardImage, songUrl, prompt || songCopy(body.occasion || '', body.recipientName || '', lang).imagePrompt)
        return json(200, queuePayload(kind, cost, queued, { imageUrl: cardImage, audioUrl: songUrl }))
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
      return json(200, {
        kind,
        cost,
        status: 'COMPLETED',
        url,
        resultKind: 'video',
        imageUrl: body.imageUrl,
        audioUrl: body.audioUrl,
      })
    }

    if (kind === 'restore') {
      if (!body.imageUrl) return json(400, { error: 'Image is required for photo restoration' })
      const imageUrlValue = await resolveFalImageUrl(body.imageUrl)
      try {
        const queued = await falSubmit(GFPGAN_MODEL, { image_url: imageUrlValue, version: '1.4', scale: 2 })
        return json(200, queuePayload(kind, cost, queued, { imageUrl: imageUrlValue }))
      } catch {
        const queued = await falSubmit('fal-ai/codeformer', {
          image_url: imageUrlValue,
          fidelity: 0.7,
          upscale_factor: 2,
          face_upscale: true,
        })
        return json(200, queuePayload(kind, cost, queued, { imageUrl: imageUrlValue }))
      }
    }

    if (kind === 'lipsync') {
      if (!body.imageUrl) return json(400, { error: 'Image is required for talking photo' })
      if (!prompt) return json(400, { error: 'Speech text is required' })
      if (prompt.length > 200) return json(400, { error: 'Speech text must be 200 characters or fewer' })
      const speech = await generateVoice(prompt)
      const imageUrlValue = await resolveFalImageUrl(body.imageUrl)
      const queued = await submitTalkingPhoto(imageUrlValue, speech.url)
      return json(200, queuePayload(kind, cost, queued, { imageUrl: imageUrlValue, audioUrl: speech.url }))
    }

    if (kind === 'song') {
      const occasion = (body.occasion || prompt).trim()
      const recipientName = (body.recipientName || '').trim()
      if (!occasion) return json(400, { error: 'Occasion is required' })
      const copy = songCopy(occasion, recipientName, lang)
      const image = await generateImage(copy.imagePrompt, '1:1', body.seed)
      const queued = await submitMusic(copy.stylePrompt, copy.lyrics)
      return json(200, queuePayload(kind, cost, queued, { imageUrl: image.url }))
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
