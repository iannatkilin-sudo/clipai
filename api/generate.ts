import { handleGenerate } from '../server/generate.js'

export const maxDuration = 300

// Vercel serverless entry for Fal.ai generation.
// Image / storyboard: fal-ai/flux/schnell
// Text → video: fal-ai/minimax/hailuo-2.3-fast/standard/text-to-video, fal-ai/kling-video/v2.6/pro/text-to-video
// Photo → video: fal-ai/minimax/hailuo-2.3-fast/standard/image-to-video, fal-ai/kling-video/v2.6/pro/image-to-video, fal-ai/live-portrait
// If Hailuo 2.3 Fast text-to-video is missing or deprecated, submit falls back to fal-ai/minimax/hailuo-2.3/standard/text-to-video.
// If fal-ai/live-portrait returns deprecated, 404, or 422, submit falls back to fal-ai/minimax/hailuo-02-fast/image-to-video.
// Face Restore: fal-ai/codeformer
// Photo Restore + Animate: fal-ai/gfpgan (fallback fal-ai/codeformer), optional fal-ai/ddcolor, then Hailuo 2.3 Fast or MiniMax H3 image-to-video.
// Talking Photo: Kokoro or F5-TTS, then fal-ai/sadtalker (fallback minimax/h3-max/lip-sync/image-to-video).
// AI Song Card: fal-ai/flux/schnell plus fal-ai/minimax-music/v2, then MiniMax H3 image-to-video with the song as target audio.
// Hailuo 2.3 Fast is the default Photo → Video model. Hailuo receives image_url, prompt, duration "6" or "10", and prompt_optimizer: false.
// Kling 2.6 Pro image-to-video uses start_image_url, prompt, duration "5", and generate_audio: false.
// End Frame Lock is off by default. When enabled, end_image_url: image_url is sent to Kling so the last frame matches the source photo.
// Video jobs use Fal queue submit + status polling so each Vercel request stays short.
// Status polling uses Fal's status_url and response_url. If they are missing, the base model queue URL is used.
// action === "status" always GETs status_url with Authorization: Key FAL_KEY and no body.
// When status is COMPLETED, GET response_url and return { status: "COMPLETED", url } from video.url, data.video.url, or output.video.url.
// Auth uses process.env.FAL_KEY inside the shared handler.
export async function POST(request: Request) {
  return handleGenerate(request)
}

export default async function handler(
  req: { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown },
  res: { status: (code: number) => { json: (body: unknown) => void } },
) {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
  }
  const request = new Request('https://clipai.local/api/generate', {
    method: req.method || 'POST',
    headers,
    body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : undefined,
  })
  const response = await handleGenerate(request)
  res.status(response.status).json(await response.json())
}
