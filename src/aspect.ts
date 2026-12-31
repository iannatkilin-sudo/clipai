import type { AspectChoice, AspectRatio, FillMode, RepurposeJob } from './types'

const PRESENTATION =
  /(презентац|скринкаст|лекци|слайд|вебинар|демонстрац|график|screen.?cast|presentation|lecture|slides|webinar|screencast|keynote)/i

export const STUDIO_ASPECTS: AspectRatio[] = ['9:16', '4:5', '1:1', '16:9']

export function resolveAspect(
  choice: AspectChoice,
  meta: { width?: number; height?: number; name?: string; topic?: string } = {},
): AspectRatio {
  if (choice !== 'auto') return choice
  const hay = `${meta.name || ''} ${meta.topic || ''}`
  if (PRESENTATION.test(hay)) return '16:9'
  if (meta.width && meta.height && meta.height > meta.width * 1.05) return '9:16'
  return '9:16'
}

export function captionLiftFor(aspect: AspectRatio) {
  if (aspect === '16:9') return 8
  if (aspect === '1:1') return 12
  if (aspect === '4:5') return 14
  return 18
}

export function exportSize(aspect: AspectRatio) {
  if (aspect === '16:9') return { width: 1920, height: 1080 }
  if (aspect === '1:1') return { width: 1080, height: 1080 }
  if (aspect === '4:5') return { width: 1080, height: 1350 }
  return { width: 1080, height: 1920 }
}

export function defaultFillMode(job: Pick<RepurposeJob, 'aspect' | 'sourceName' | 'topic'>): FillMode {
  if (job.aspect === '16:9') return 'blur'
  if (job.aspect === 'auto' && PRESENTATION.test(`${job.sourceName} ${job.topic || ''}`)) return 'blur'
  return 'focus'
}
