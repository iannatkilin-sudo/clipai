export type Lang = 'ru' | 'en'
export type View = 'landing' | 'studio' | 'privacy' | 'terms' | 'refund'
export type Billing = 'pack' | 'subscription'
export type BillPeriod = 'monthly' | 'yearly'
export type PlanId = 'free' | 'starter' | 'pro'
export type PayTab = 'ru' | 'foreign' | 'crypto'
export type CryptoNet = 'bep20' | 'trc20'
export type SpeechLang = 'ru' | 'en' | 'auto'
export type ClipLength = 'auto' | 'short' | 'medium'
export type CaptionStyle = 'hormozi' | 'minimal' | 'neon' | 'karaoke'
export type SourceKind = 'file' | 'youtube' | 'vk' | 'drive' | 'yandex' | 'direct'
export type ProcessStep = 'transcribe' | 'moments' | 'focus' | 'captions'

export type CaptionWord = {
  text: string
  start: number
  end: number
}

export type ClipCaptions = {
  text: string
  font: string
  color: string
  highlight: string
  lift: number
  words: CaptionWord[]
}

export type ViralClip = {
  id: string
  title: string
  start: number
  end: number
  score: number
  reason: string
  hashtags: string[]
  captions: ClipCaptions
  autoFocus: boolean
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
}
