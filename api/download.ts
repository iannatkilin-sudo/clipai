import { handleDownload } from '../server/generate.js'

export async function GET(request: Request) {
  return handleDownload(request)
}

export default async function handler(
  req: { method?: string; url?: string; headers: Record<string, string | string[] | undefined> },
  res: {
    status: (code: number) => { json: (body: unknown) => void; send: (body: unknown) => void }
    setHeader: (key: string, value: string) => void
  },
) {
  const request = new Request(`https://clipai.local${req.url || '/api/download'}`)
  const response = await handleDownload(request)
  if (!response.ok) {
    res.status(response.status).json(await response.json())
    return
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  res.setHeader('Content-Type', response.headers.get('content-type') || 'application/octet-stream')
  res.setHeader('Content-Disposition', 'attachment')
  res.status(200).send(buffer)
}
