export type Lang = 'ru' | 'en'
export type View = 'landing' | 'studio' | 'privacy' | 'terms'
export type StudioMode = 'short' | 'storyboard' | 't2v' | 'i2v' | 't2i' | 'voice' | 'restore' | 'lipsync' | 'song'
export type ResultKind = 'image' | 'video' | 'audio' | 'storyboard'
export type Aspect = '16:9' | '9:16' | '1:1'
export type Duration = '5s' | '6s' | '8s' | '10s'
export type Billing = 'pack' | 'subscription'
export type BillPeriod = 'monthly' | 'yearly'
export type PlanId = 'mini' | 'creator' | 'studio'
export type PayTab = 'card' | 'crypto'
export type CryptoNet = 'bep20' | 'trc20'
export type ModelId = 'kling' | 'veo' | 'flux' | 'eleven' | 'kling-pro' | 'live-portrait' | 'hailuo' | 'seedance' | 'kling-v3' | 'veo-fast'

export type GalleryItem = {
  id: string
  createdAt: number
  mode: StudioMode
  model: ModelId
  prompt: string
  aspect: Aspect
  duration: Duration
  previewUrl: string
  resultUrl?: string
  resultKind?: ResultKind
  sourceName?: string
  sourceUrl?: string
  cost?: number
  script?: string
  frames?: { url: string; caption: string }[]
  seed?: number | null
  audioUrl?: string
}

export type StudioDraft = {
  prompt: string
  mode?: StudioMode
}
