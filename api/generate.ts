import { handleGenerate } from '../server/generate.js'

export const maxDuration = 300

// Vercel serverless entry for Fal.ai generation.
// Image / storyboard: fal-ai/flux/schnell
// Text → video: fal-ai/minimax/hailuo-02/standard/text-to-video, fal-ai/kling-video/v2.1/pro/text-to-video
// Photo → video: fal-ai/live-portrait, fal-ai/minimax/hailuo-02/standard/image-to-video, fal-ai/kling-video/v2.1/pro/image-to-video
// Face Restore: fal-ai/codeformer
// Video audio is disabled with generate_audio: false
// Duration comes from the client. Kling and Hailuo receive "5" or "10".
// Video jobs use Fal queue submit + status polling so each Vercel request stays short.
// Status polling uses Fal's status_url and response_url. If they are missing, the base model queue URL is used.
// action === "status" always GETs status_url with Authorization: Key FAL_KEY and no body.
// A non-200 status response returns { status: "ERROR", error }. COMPLETED then GETs response_url and returns the video URL.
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
