export type Lang = 'ru' | 'en'
export type View = 'landing' | 'studio' | 'privacy' | 'terms'
export type StudioMode = 'short' | 't2v' | 'i2v' | 't2i' | 'voice'
export type Aspect = '16:9' | '9:16' | '1:1'
export type Duration = '5s' | '10s'
export type Billing = 'pack' | 'subscription'
export type BillPeriod = 'monthly' | 'yearly'
export type PlanId = 'mini' | 'creator' | 'studio'
export type PayTab = 'card' | 'crypto'
export type CryptoNet = 'bep20' | 'trc20'
export type ModelId = 'kling' | 'veo' | 'flux' | 'eleven'

export type GalleryItem = {
  id: string
  createdAt: number
  mode: StudioMode
  model: ModelId
  prompt: string
  aspect: Aspect
  duration: Duration
  previewUrl: string
  sourceName?: string
  script?: string
}

export type StudioDraft = {
  prompt: string
  mode?: StudioMode
}
