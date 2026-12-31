import type { ViralClip } from './types'

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number,
  autoFocus: boolean,
) {
  const vw = video.videoWidth || width
  const vh = video.videoHeight || height
  const scale = autoFocus ? Math.max(width / vw, height / vh) : Math.min(width / vw, height / vh)
  const dw = vw * scale
  const dh = vh * scale
  const dx = (width - dw) / 2
  const dy = (height - dh) / 2
  ctx.fillStyle = '#0B0D12'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(video, dx, dy, dw, dh)
}

function drawCaptions(ctx: CanvasRenderingContext2D, clip: ViralClip, time: number, width: number, height: number) {
  const active = clip.captions.words.filter((word) => time >= word.start && time <= word.end)
  const line = active.length > 0 ? clip.captions.words : [{ text: clip.captions.text, start: clip.start, end: clip.end }]
  ctx.textAlign = 'center'
  ctx.font = `800 54px ${clip.captions.font}, sans-serif`
  const y = height - Math.round((clip.captions.lift / 100) * height) - 80
  let x = width / 2
  const text = line.map((word) => word.text).join(' ')
  ctx.lineWidth = 10
  ctx.strokeStyle = 'rgba(0,0,0,0.72)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = clip.captions.color
  ctx.fillText(text, x, y)
  if (active[0]) {
    ctx.fillStyle = clip.captions.highlight
    ctx.fillText(active[0].text, x, y + 70)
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

  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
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
      drawCover(ctx, video, canvas.width, canvas.height, clip.autoFocus)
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
  link.download = `${clip.id}-1080p.${mime.includes('mp4') ? 'mp4' : 'webm'}`
  link.click()
  URL.revokeObjectURL(href)
}
