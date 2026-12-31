import { captionLiftFor, defaultFillMode } from './aspect'
import type { AspectRatio, CaptionStyle, ClipCaptions, ClipLength, Lang, RepurposeJob, SpeechLang, ViralClip } from './types'

const YOUTUBE_ID = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/i
const DRIVE_ID = /drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/i
const VK_ID = /(?:vk\.com|vkvideo\.ru)\/(?:video|clip)(-?\d+)_(\d+)/i
const YANDEX_HOST = /(?:disk\.yandex\.(?:ru|com)|yadi\.sk)\//i

export function parseSourceUrl(raw: string) {
  const value = raw.trim()
  if (!value) return null
  const youtube = value.match(YOUTUBE_ID)
  if (youtube?.[1]) {
    return { kind: 'youtube' as const, youtubeId: youtube[1], url: `https://www.youtube.com/watch?v=${youtube[1]}` }
  }
  const vk = value.match(VK_ID)
  if (vk?.[1] && vk[2]) {
    return { kind: 'vk' as const, vk: { oid: vk[1], id: vk[2] }, url: value }
  }
  const drive = value.match(DRIVE_ID)
  if (drive?.[1]) {
    return {
      kind: 'drive' as const,
      url: `https://drive.google.com/uc?export=download&id=${drive[1]}`,
    }
  }
  if (YANDEX_HOST.test(value)) {
    return { kind: 'yandex' as const, url: value }
  }
  try {
    const parsed = new URL(value)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { kind: 'direct' as const, url: parsed.toString() }
    }
  } catch {
    return null
  }
  return null
}

export function formatTimecode(seconds: number) {
  const safe = Math.max(0, seconds)
  const minutes = Math.floor(safe / 60)
  const rest = Math.floor(safe % 60)
  const frames = Math.floor((safe % 1) * 10)
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}.${frames}`
}

export function clipDurationFor(length: ClipLength, sourceDuration: number) {
  if (length === 'short') return Math.min(28, Math.max(12, sourceDuration / 8))
  if (length === 'medium') return Math.min(56, Math.max(32, sourceDuration / 6))
  return Math.min(45, Math.max(18, sourceDuration / 7))
}

function styleDefaults(style: CaptionStyle): Pick<ClipCaptions, 'font' | 'color' | 'highlight' | 'lift'> {
  if (style === 'minimal') return { font: 'Unbounded', color: '#F8FAFC', highlight: '#93C5FD', lift: 22 }
  if (style === 'neon') return { font: 'Unbounded', color: '#67E8F9', highlight: '#F0ABFC', lift: 20 }
  if (style === 'karaoke') return { font: 'Rubik', color: '#E2E8F0', highlight: '#FACC15', lift: 18 }
  return { font: 'Montserrat', color: '#FFFFFF', highlight: '#FDE047', lift: 18 }
}

function splitWords(text: string, start: number, end: number) {
  const parts = text.split(/\s+/).filter(Boolean)
  const span = Math.max(0.8, end - start)
  return parts.map((word, index) => {
    const wordStart = start + (span * index) / parts.length
    const wordEnd = start + (span * (index + 1)) / parts.length
    return { text: word, start: wordStart, end: wordEnd }
  })
}

function withTopic<T extends { title: string; reason: string; tags: string[] }>(copy: T, topic: string, useRu: boolean) {
  const clean = topic.trim()
  if (!clean) return copy
  const token = clean.split(/[,\s]+/).find(Boolean) || clean
  const tag = `#${token.replace(/^#/, '').slice(0, 24)}`
  return {
    ...copy,
    title: useRu ? `${copy.title}: ${clean}` : `${copy.title}: ${clean}`,
    reason: useRu ? `Момент по теме «${clean}». ${copy.reason}` : `Moment about “${clean}”. ${copy.reason}`,
    tags: copy.tags.includes(tag) ? copy.tags : [tag, ...copy.tags],
  }
}

function clipCopy(index: number, lang: Lang, speechLang: SpeechLang, topic = '') {
  const useRu = speechLang === 'ru' || (speechLang === 'auto' && lang === 'ru')
  const ru = [
    {
      title: 'Хук, который удерживает с первой секунды',
      reason: 'Сильный вопрос в начале и плотный ритм речи повышают досмотр в Shorts и Reels.',
      line: 'Если вы досмотрите до конца, этот приём изменит то, как вы монтируете ролики.',
      tags: ['#шортс', '#рилс', '#вкклипы'],
    },
    {
      title: 'Одна мысль — один клип',
      reason: 'Законченная мысль без долгого вступления хорошо работает в ленте TikTok.',
      line: 'Главная ошибка длинных видео в том, что зритель не понимает, зачем смотреть дальше.',
      tags: ['#tiktok', '#editing', '#creator'],
    },
    {
      title: 'Цифра, которую хочется переслать',
      reason: 'Конкретный факт и короткая пауза после него повышают сохранения и репосты.',
      line: 'Запомните эту цифру: большинство роликов теряют зрителя ещё до десятой секунды.',
      tags: ['#reels', '#growth', '#content'],
    },
    {
      title: 'Конфликт и быстрый вывод',
      reason: 'Контраст «ошибка → решение» даёт понятный сюжет даже без контекста полного видео.',
      line: 'Сначала покажите ошибку, затем сразу дайте решение. Так клип смотрят до конца.',
      tags: ['#story', '#shorts', '#tips'],
    },
    {
      title: 'Фраза для комментариев',
      reason: 'Открытый вопрос в финале провоцирует комментарии и повторные просмотры.',
      line: 'А вы бы сделали так же? Напишите в комментариях, какой вариант ближе вам.',
      tags: ['#comments', '#engage', '#viral'],
    },
    {
      title: 'Практический шаг за 20 секунд',
      reason: 'Пошаговый совет легко сохранить, поэтому ролик чаще попадает в рекомендации.',
      line: 'Сделайте три шага: уберите паузы, оставьте одну мысль и поставьте субтитры крупно.',
      tags: ['#howto', '#captions', '#shorts'],
    },
    {
      title: 'Эмоция спикера крупным планом',
      reason: 'Авто-фокус на лице удерживает внимание, когда исходник снят горизонтально.',
      line: 'Смотрите не только на слова, но и на реакцию. Именно она делает клип живым.',
      tags: ['#speaker', '#focus', '#reels'],
    },
    {
      title: 'Оффер без длинной подводки',
      reason: 'Короткий призыв в конце клипа помогает перевести просмотр в переход по ссылке.',
      line: 'Если разбор полезен, сохраните ролик и откройте полное видео по ссылке в профиле.',
      tags: ['#offer', '#cta', '#creator'],
    },
    {
      title: 'Миф, который ломает ожидание',
      reason: 'Разрушение привычного мифа даёт высокий CTR у холодной аудитории.',
      line: 'Миф в том, что длинное видео нельзя нарезать без потери смысла. Можно, если резать по мысли.',
      tags: ['#myth', '#youtube', '#shorts'],
    },
    {
      title: 'Финал, который хочется пересмотреть',
      reason: 'Кольцевая концовка возвращает к первой фразе и увеличивает повторные просмотры.',
      line: 'Вернитесь к первой секунде: именно этот хук решает, останется зритель или уйдёт.',
      tags: ['#loop', '#retention', '#tiktok'],
    },
  ]
  const en = [
    {
      title: 'A hook that holds from the first second',
      reason: 'A sharp opening question and tight pacing lift completion on Shorts and Reels.',
      line: 'If you stay to the end, this cut will change how you edit every long video.',
      tags: ['#shorts', '#hook', '#viral'],
    },
    {
      title: 'One idea, one clip',
      reason: 'A finished thought without a long intro performs well in the TikTok feed.',
      line: 'The main mistake in long videos is that viewers never learn why they should keep watching.',
      tags: ['#tiktok', '#editing', '#creator'],
    },
    {
      title: 'A number people want to share',
      reason: 'A concrete fact plus a short pause after it increases saves and reposts.',
      line: 'Remember this number: most videos lose the viewer before the tenth second.',
      tags: ['#reels', '#growth', '#content'],
    },
    {
      title: 'Conflict, then a fast takeaway',
      reason: 'The error-to-solution contrast creates a clear story even without the full video.',
      line: 'Show the mistake first, then give the fix immediately. That is how a clip gets watched through.',
      tags: ['#story', '#shorts', '#tips'],
    },
    {
      title: 'A line that invites comments',
      reason: 'An open question at the end drives comments and repeat views.',
      line: 'Would you do it the same way? Tell me in the comments which option is closer to you.',
      tags: ['#comments', '#engage', '#viral'],
    },
    {
      title: 'A practical step in 20 seconds',
      reason: 'A save-worthy tip is more likely to be pushed into recommendations.',
      line: 'Do three things: cut the pauses, keep one idea, and make the captions large.',
      tags: ['#howto', '#captions', '#shorts'],
    },
    {
      title: 'Speaker emotion in a tight crop',
      reason: 'Auto-focus on the face holds attention when the source was filmed horizontally.',
      line: 'Watch the reaction, not only the words. That is what makes the clip feel alive.',
      tags: ['#speaker', '#focus', '#reels'],
    },
    {
      title: 'An offer without a long setup',
      reason: 'A short call to action at the end helps turn a view into a profile visit.',
      line: 'If this breakdown helped, save the clip and open the full video from the profile link.',
      tags: ['#offer', '#cta', '#creator'],
    },
    {
      title: 'A myth that breaks the pattern',
      reason: 'Breaking a familiar myth lifts click-through with a cold audience.',
      line: 'The myth is that a long video cannot be clipped without losing meaning. It can, if you cut on the idea.',
      tags: ['#myth', '#youtube', '#shorts'],
    },
    {
      title: 'An ending people rewatch',
      reason: 'A looped close returns to the first line and increases repeat views.',
      line: 'Go back to the first second: that hook decides whether the viewer stays or leaves.',
      tags: ['#loop', '#retention', '#tiktok'],
    },
  ]
  return withTopic((useRu ? ru : en)[index % 10], topic, useRu)
}

const EMOJI = ['🔥', '⚡', '💡', '🎯', '✨', '🚀', '👀', '💬', '📌', '🔁']
const BROLL_RU = ['Крупный план реакции', 'Схема на экране', 'Перебивка продукта', 'Текст-акцент']
const BROLL_EN = ['Reaction close-up', 'On-screen diagram', 'Product cutaway', 'Text accent']

export function buildClips(job: RepurposeJob, sourceDuration: number, lang: Lang, aspect: AspectRatio): ViralClip[] {
  const duration = Math.max(12, sourceDuration || 180)
  const clipLength = Math.min(clipDurationFor(job.clipLength, duration), duration)
  const count = 10
  const gap = count === 1 ? 0 : Math.max(0, (duration - clipLength) / (count - 1))
  const defaults = styleDefaults(job.captionStyle)
  const fillMode = defaultFillMode(job)
  const useRu = job.speechLang === 'ru' || (job.speechLang === 'auto' && lang === 'ru')
  const brollLabels = useRu ? BROLL_RU : BROLL_EN

  return Array.from({ length: count }, (_, index) => {
    const start = Math.min(duration - clipLength, index * gap)
    const end = Math.min(duration, start + clipLength)
    const copy = clipCopy(index, lang, job.speechLang, job.topic)
    const score = Math.max(84, 98 - index)
    return {
      id: `clip-${index + 1}-${Math.round(start * 10)}`,
      title: copy.title,
      start,
      end,
      score,
      reason: copy.reason,
      breakdown: {
        hook: Math.min(99, score + 1),
        retention: Math.max(80, score - 2),
        value: Math.max(78, score - 3),
      },
      hashtags: copy.tags,
      aspect,
      fillMode,
      autoZoom: true,
      broll: true,
      inserts: [
        { id: `${index}-a`, label: brollLabels[index % brollLabels.length], at: start + (end - start) * 0.35 },
        { id: `${index}-b`, label: brollLabels[(index + 1) % brollLabels.length], at: start + (end - start) * 0.68 },
      ],
      musicId: 'night-loop',
      musicVolume: 0.12,
      captions: {
        text: copy.line,
        ...defaults,
        lift: captionLiftFor(aspect),
        autoEmoji: true,
        emoji: EMOJI[index % EMOJI.length],
        words: splitWords(copy.line, start, end),
      },
    }
  }).sort((a, b) => b.score - a.score)
}

export function applyCaptionStyle(clip: ViralClip, style: CaptionStyle): ViralClip {
  return {
    ...clip,
    captions: {
      ...clip.captions,
      ...styleDefaults(style),
    },
  }
}

export function rebuildCaptionWords(clip: ViralClip, text: string): ViralClip {
  const previous = new Map(clip.captions.words.map((word) => [word.text, word.emphasized]))
  return {
    ...clip,
    captions: {
      ...clip.captions,
      text,
      words: splitWords(text, clip.start, clip.end).map((word) => ({
        ...word,
        emphasized: previous.get(word.text),
      })),
    },
  }
}

export function retimedClip(clip: ViralClip, start: number, end: number): ViralClip {
  const nextEnd = Math.max(start + 3, end)
  return {
    ...clip,
    start,
    end: nextEnd,
    captions: {
      ...clip.captions,
      words: splitWords(clip.captions.text, start, nextEnd).map((word, index) => ({
        ...word,
        emphasized: clip.captions.words[index]?.emphasized,
      })),
    },
    inserts: clip.inserts.map((insert) => ({
      ...insert,
      at: Math.min(nextEnd, Math.max(start, insert.at)),
    })),
  }
}

export function minutesForDuration(seconds: number) {
  return Math.max(1, Math.ceil(Math.max(1, seconds) / 60))
}
