export type Lang = 'ru' | 'en'
export type View = 'landing' | 'studio' | 'privacy' | 'terms' | 'refund'
export type Billing = 'pack' | 'subscription'
export type BillPeriod = 'monthly' | 'yearly'
export type PlanId = 'free' | 'starter' | 'pro'
export type PayTab = 'ru' | 'foreign' | 'crypto' | 'stars'
export type CryptoNet = 'bep20' | 'trc20'
export type SpeechLang = 'ru' | 'en' | 'auto'
export type ClipLength = 'auto' | 'short' | 'medium'
export type CaptionStyle = 'hormozi' | 'minimal' | 'neon' | 'karaoke'
export type AspectChoice = '9:16' | 'auto' | '4:5' | '1:1' | '16:9'
export type AspectRatio = '9:16' | '4:5' | '1:1' | '16:9'
export type FillMode = 'focus' | 'blur'
export type SourceKind = 'file' | 'youtube' | 'vk' | 'drive' | 'yandex' | 'direct'
export type ProcessStep = 'load' | 'whisper' | 'hooks' | 'frame' | 'assemble'
export type StudioPhase = 'idle' | 'analyze' | 'pick' | 'render' | 'ready'
export type MusicCategory = 'motivation' | 'lofi' | 'drive' | 'soft'

export type CaptionWord = {
  text: string
  start: number
  end: number
  emphasized?: boolean
}

export type ClipCaptions = {
  text: string
  font: string
  color: string
  highlight: string
  lift: number
  words: CaptionWord[]
  autoEmoji: boolean
  emoji: string
}

export type ScoreBreakdown = {
  hook: number
  retention: number
  value: number
}

export type BrollInsert = {
  id: string
  label: string
  at: number
}

export type ViralClip = {
  id: string
  title: string
  start: number
  end: number
  score: number
  reason: string
  breakdown: ScoreBreakdown
  hashtags: string[]
  captions: ClipCaptions
  aspect: AspectRatio
  fillMode: FillMode
  autoZoom: boolean
  broll: boolean
  inserts: BrollInsert[]
  musicId: string | null
  musicVolume: number
  locked?: boolean
  watermark?: boolean
  duplicate?: boolean
  hookTitle: boolean
  hookText: string
  uniquify: boolean
  thumbnailUrl?: string
  videoUrl?: string
}

export type RepurposeJob = {
  sourceUrl: string
  sourceName: string
  sourceKind: SourceKind
  youtubeId?: string
  vk?: { oid: string; id: string }
  topic?: string
  speechLang: SpeechLang
  clipLength: ClipLength
  captionStyle: CaptionStyle
  aspect: AspectChoice
  segmentLimit?: number
}
