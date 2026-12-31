import type { IncomingMessage, ServerResponse } from 'node:http'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { handleDownload, handleGenerate } from './server/generate.js'

function readBody(req: IncomingMessage) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function sendNode(res: ServerResponse, response: Response) {
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  res.end(Buffer.from(await response.arrayBuffer()))
}

function apiPlugin(): Plugin {
  return {
    name: 'clipai-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''
        try {
          if (url.startsWith('/api/generate') && req.method === 'POST') {
            const body = await readBody(req)
            const headers = new Headers()
            for (const [key, value] of Object.entries(req.headers)) {
              if (typeof value === 'string') headers.set(key, value)
            }
            const request = new Request('http://127.0.0.1/api/generate', {
              method: 'POST',
              headers,
              body,
            })
            await sendNode(res, await handleGenerate(request))
            return
          }
          if (url.startsWith('/api/download') && req.method === 'GET') {
            await sendNode(res, await handleDownload(new Request(`http://127.0.0.1${url}`)))
            return
          }
        } catch (caught) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: caught instanceof Error ? caught.message : 'API error' }))
          return
        }
        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const [key, value] of Object.entries(env)) {
    if (!process.env[key]) process.env[key] = value
  }

  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    plugins: [react(), apiPlugin()],
    server: {
      host: '127.0.0.1',
      port: 43123,
      strictPort: true,
    },
    preview: {
      host: '127.0.0.1',
      port: 43123,
      strictPort: true,
    },
  }
})
