import { handleGenerate } from '../server/generate.js'

export const maxDuration = 300

// Vercel serverless entry for Fal.ai generation.
// Image / storyboard: fal-ai/flux/schnell
// Text → video: bytedance/seedance-2.0/text-to-video, fal-ai/kling-video/v3/pro/text-to-video, fal-ai/veo3.1/fast
// Photo → video: bytedance/seedance-2.0/image-to-video, fal-ai/kling-video/v3/pro/image-to-video, fal-ai/veo3.1/fast/image-to-video
// Face Restore: fal-ai/codeformer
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
