import type { Lang } from './types'

type GalleryItem = {
  id: string
  mode: string
  resultUrl?: string
  resultKind?: string
}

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
    ? sampleSvg('Образец klipmy.com', 'Фото → Видео')
    : sampleSvg('klipmy.com sample', 'Photo → Video')
}

const MIN_MODEL_SIDE = 512

export async function toModelImageUrl(src: string) {
  const image = await loadImage(src)
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  if (!width || !height) return src

  const minSide = Math.min(width, height)
  const needsUpscale = minSide < MIN_MODEL_SIDE
  const alreadyRaster =
    src.startsWith('data:image/png') ||
    src.startsWith('data:image/jpeg') ||
    src.startsWith('data:image/jpg') ||
    src.startsWith('data:image/webp') ||
    src.startsWith('http://') ||
    src.startsWith('https://')

  if (!needsUpscale && alreadyRaster) return src

  const scale = needsUpscale ? MIN_MODEL_SIDE / minSide : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(MIN_MODEL_SIDE, Math.ceil(width * scale))
  canvas.height = Math.max(MIN_MODEL_SIDE, Math.ceil(height * scale))
  if (!needsUpscale) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return src
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export async function downloadResult(item: GalleryItem) {
  const source = item.resultUrl
  if (!source) throw new Error('Generated file URL is missing')
  const extension =
    item.resultKind === 'audio'
      ? 'wav'
      : item.resultKind === 'video' ||
          item.mode === 't2v' ||
          item.mode === 'i2v' ||
          item.mode === 'short' ||
          item.mode === 'restore' ||
          item.mode === 'lipsync' ||
          item.mode === 'song'
        ? 'mp4'
        : 'png'
  if (item.resultKind === 'video' && !source.startsWith('http')) {
    throw new Error('Generated video URL is missing')
  }
  const href = source.startsWith('http') ? `/api/download?url=${encodeURIComponent(source)}` : source
  const response = await fetch(href)
  if (!response.ok) {
    let message = 'Could not download the generated file'
    try {
      const payload = (await response.json()) as { error?: string }
      if (payload.error) message = payload.error
    } catch {
      // Keep the default download error if the proxy did not return JSON.
    }
    throw new Error(message)
  }
  const blob = await response.blob()
  if (item.resultKind === 'video' && blob.type && !blob.type.includes('video') && !blob.type.includes('octet-stream') && !blob.type.includes('mp4')) {
    throw new Error('Download did not return a video file')
  }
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
    if (src.startsWith('http://') || src.startsWith('https://')) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image'))
    image.src = src
  })
}
