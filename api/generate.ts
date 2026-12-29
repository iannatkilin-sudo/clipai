import { handleGenerate } from '../server/generate.js'

export const maxDuration = 300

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
