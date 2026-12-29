import type { Aspect, GalleryItem, Lang, StudioMode } from './types'

function sampleSvg(title: string, mode: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#070D0E"/>
      <stop offset="1" stop-color="#123038"/>
    </linearGradient>
  </defs>
  <rect width="960" height="640" fill="url(#g)"/>
  <circle cx="720" cy="160" r="90" fill="#06B6D4" opacity="0.85"/>
  <rect x="120" y="280" width="420" height="220" rx="28" fill="#10191D" stroke="rgba(6,182,212,0.45)"/>
  <text x="160" y="380" font-family="Inter, sans-serif" font-size="36" fill="#F8FAFC">${title}</text>
  <text x="160" y="430" font-family="Inter, sans-serif" font-size="22" fill="#8B5CF6">${mode}</text>
</svg>`)}`
}

export function samplePhotoUrl(lang: Lang) {
  return lang === 'ru'
    ? sampleSvg('Образец ClipAi.io', 'Фото → Видео')
    : sampleSvg('ClipAi.io sample', 'Photo → Video')
}

function canvasSize(aspect: Aspect) {
  if (aspect === '9:16') return { w: 720, h: 1280 }
  if (aspect === '1:1') return { w: 960, h: 960 }
  return { w: 1280, h: 720 }
}

export async function renderPreview(options: {
  prompt: string
  mode: StudioMode
  aspect: Aspect
  lang: Lang
  sourceUrl?: string
}): Promise<string> {
  const { w, h } = canvasSize(options.aspect)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return samplePhotoUrl(options.lang)

  const gradient = ctx.createLinearGradient(0, 0, w, h)
  gradient.addColorStop(0, '#070D0E')
  gradient.addColorStop(0.55, '#102226')
  gradient.addColorStop(1, '#1A1430')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)

  if (options.sourceUrl) {
    try {
      const image = await loadImage(options.sourceUrl)
      const scale = Math.max(w / image.width, h / image.height)
      const dw = image.width * scale
      const dh = image.height * scale
      ctx.globalAlpha = 0.42
      ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh)
      ctx.globalAlpha = 1
    } catch {
      // Keep the generated backdrop if the source cannot be drawn.
    }
  }

  ctx.fillStyle = 'rgba(16, 25, 29, 0.86)'
  roundRect(ctx, w * 0.08, h * 0.62, w * 0.84, h * 0.26, 28)
  ctx.fill()
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.45)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#8B5CF6'
  ctx.font = `600 ${Math.round(h * 0.028)}px Inter, sans-serif`
  const badge =
    options.mode === 'short'
      ? options.lang === 'ru'
        ? 'Viral Short · 3 сцены'
        : 'Viral Short · 3 scenes'
      : options.lang === 'ru'
        ? 'Демо-результат ClipAi.io'
        : 'ClipAi.io demo result'
  ctx.fillText(badge, w * 0.12, h * 0.69)

  ctx.fillStyle = '#F8FAFC'
  ctx.font = `700 ${Math.round(h * 0.036)}px "Plus Jakarta Sans", sans-serif`
  wrapText(ctx, options.prompt || 'ClipAi.io', w * 0.12, h * 0.76, w * 0.76, Math.round(h * 0.045))

  ctx.fillStyle = '#06B6D4'
  ctx.beginPath()
  ctx.arc(w * 0.12, h * 0.16, Math.min(w, h) * 0.035, 0, Math.PI * 2)
  ctx.fill()

  return canvas.toDataURL('image/png')
}

export async function downloadResult(item: GalleryItem) {
  const source = item.resultUrl || item.previewUrl
  const extension = item.resultKind === 'audio' ? 'wav' : item.resultKind === 'video' || item.mode === 't2v' || item.mode === 'i2v' || item.mode === 'short' ? 'mp4' : 'png'
  const href = source.startsWith('http') ? `/api/download?url=${encodeURIComponent(source)}` : source
  const response = await fetch(href)
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `clipai-${item.id}.${extension}`
  link.click()
  URL.revokeObjectURL(url)
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image'))
    image.src = src
  })
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(/\s+/)
  let line = ''
  let cursor = y
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, cursor)
      line = word
      cursor += lineHeight
      if (cursor > y + lineHeight * 2) break
    } else {
      line = next
    }
  }
  if (line) ctx.fillText(line, x, cursor)
}
