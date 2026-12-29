import type { Lang } from './types'

const CYRILLIC = /[а-яё]/i
const LATIN = /[a-z]/i

export function promptLanguage(text: string, fallback: Lang): Lang {
  if (CYRILLIC.test(text)) return 'ru'
  if (LATIN.test(text)) return 'en'
  return fallback
}

const PHOTO_VIDEO_GUARD =
  'Strictly preserve exact facial identity, original lighting and natural colors from the source photo, subtle realistic motion, static camera'

export function enhancePrompt(idea: string, lang: Lang, mode?: string): string {
  const clean = idea.trim().replace(/\s+/g, ' ')
  if (mode === 'i2v') {
    if (!clean) return PHOTO_VIDEO_GUARD
    if (clean.includes(PHOTO_VIDEO_GUARD)) return clean
    return `${clean}. ${PHOTO_VIDEO_GUARD}`
  }
  const seed = clean || (lang === 'ru' ? 'короткий кинематографичный ролик' : 'a short cinematic clip')
  if (lang === 'ru') {
    return `${capitalize(seed)}. Кинематографичная съёмка: медленный наезд камеры на объектив 35 мм, малая глубина резкости и плавное движение. Мягкий контровой свет, тёплый практический свет в кадре, лёгкая дымка и объёмные лучи. Высокая детализация, естественные тени и цветокоррекция современного рекламного ролика.`
  }
  return `${capitalize(seed)}. Cinematic shot: a slow 35mm push-in, shallow depth of field, and a smooth camera move. Soft rim light, warm practical light in frame, light haze, and volumetric beams. High detail, natural shadows, and the color grade of a modern commercial.`
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function buildShortScript(prompt: string, lang: Lang): string {
  const idea = (prompt.trim() || (lang === 'ru' ? 'короткий ролик' : 'a short clip')).replace(/[.!?…]+$/u, '')
  if (lang === 'ru') {
    return [
      `Сцена 1. Хук: ${idea}. Камера медленно приближается, контровой свет отделяет героя от фона.`,
      `Сцена 2. Развитие: деталь продукта или движения в кадре, тёплый практический свет и лёгкая дымка.`,
      `Сцена 3. Финал: общий план и голос, который коротко называет идею и оставляет кадр на паузе.`,
    ].join('\n')
  }
  return [
    `Scene 1. Hook: ${idea}. The camera eases in, and rim light separates the subject from the background.`,
    `Scene 2. Build: a product or motion detail, warm practical light, and a light haze.`,
    `Scene 3. Close: a wider shot and a voice line that names the idea and holds on the final frame.`,
  ].join('\n')
}
