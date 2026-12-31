import { exportSize } from './aspect'
import type { ViralClip } from './types'

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number,
  fillMode: ViralClip['fillMode'],
) {
  const vw = video.videoWidth || width
  const vh = video.videoHeight || height
  ctx.fillStyle = '#0B0D12'
  ctx.fillRect(0, 0, width, height)

  if (fillMode === 'blur') {
    const cover = Math.max(width / vw, height / vh) * 1.18
    const bw = vw * cover
    const bh = vh * cover
    ctx.save()
    ctx.filter = 'blur(28px)'
    ctx.drawImage(video, (width - bw) / 2, (height - bh) / 2, bw, bh)
    ctx.restore()
    const contain = Math.min(width / vw, height / vh)
    const dw = vw * contain
    const dh = vh * contain
    ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh)
    return
  }

  const scale = Math.max(width / vw, height / vh)
  const dw = vw * scale
  const dh = vh * scale
  ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh)
}

function drawCaptions(ctx: CanvasRenderingContext2D, clip: ViralClip, time: number, width: number, height: number) {
  const active = clip.captions.words.filter((word) => time >= word.start && time <= word.end)
  const line = active.length > 0 ? clip.captions.words : [{ text: clip.captions.text, start: clip.start, end: clip.end }]
  const size = clip.aspect === '16:9' ? 42 : clip.aspect === '1:1' ? 48 : 54
  ctx.textAlign = 'center'
  ctx.font = `800 ${size}px ${clip.captions.font}, sans-serif`
  const y = height - Math.round((clip.captions.lift / 100) * height) - Math.round(height * 0.04)
  const x = width / 2
  const text = line.map((word) => word.text).join(' ')
  ctx.lineWidth = 10
  ctx.strokeStyle = 'rgba(0,0,0,0.72)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = clip.captions.color
  ctx.fillText(text, x, y)
  if (active[0]) {
    ctx.fillStyle = clip.captions.highlight
    ctx.fillText(active[0].text, x, y + Math.round(size * 1.25))
  }
}

export async function exportClip1080(sourceUrl: string, clip: ViralClip) {
  const video = document.createElement('video')
  video.src = sourceUrl
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.playsInline = true
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve()
    video.onerror = () => reject(new Error('Could not load the source video for export'))
  })

  const size = exportSize(clip.aspect)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')

  const stream = canvas.captureStream(30)
  const mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm'
  const recorder = new MediaRecorder(stream, { mimeType: mime })
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }))
    recorder.onerror = () => reject(new Error('Could not record the 1080p clip'))
  })

  video.currentTime = clip.start
  await wait(120)
  recorder.start()
  await video.play()

  await new Promise<void>((resolve) => {
    const tick = () => {
      drawFrame(ctx, video, canvas.width, canvas.height, clip.fillMode)
      drawCaptions(ctx, clip, video.currentTime, canvas.width, canvas.height)
      if (video.currentTime >= clip.end || video.ended) {
        video.pause()
        resolve()
        return
      }
      window.requestAnimationFrame(tick)
    }
    tick()
  })

  recorder.stop()
  const blob = await done
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = `${clip.id}-${clip.aspect.replace(':', 'x')}.${mime.includes('mp4') ? 'mp4' : 'webm'}`
  link.click()
  URL.revokeObjectURL(href)
}
