import type { QueuedVideoJob } from './lib/generate'
import type { GalleryItem, Lang } from './types'

const LANG_KEY = 'clipai-lang'
const CREDITS_KEY = 'clipai-credits'
const GALLERY_KEY = 'clipai-gallery'
const ACTIVE_JOB_KEY = 'clipai-active-job'

export function readLang(): Lang {
  const value = localStorage.getItem(LANG_KEY)
  return value === 'en' || value === 'ru' ? value : 'ru'
}

export function writeLang(lang: Lang) {
  localStorage.setItem(LANG_KEY, lang)
}

export function readCredits() {
  const raw = localStorage.getItem(CREDITS_KEY)
  const value = raw == null ? 20 : Number(raw)
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 20
}

export function writeCredits(value: number) {
  localStorage.setItem(CREDITS_KEY, String(value))
}

export function readGallery(): GalleryItem[] {
  try {
    const raw = localStorage.getItem(GALLERY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as GalleryItem[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function writeGallery(items: GalleryItem[]) {
  try {
    localStorage.setItem(GALLERY_KEY, JSON.stringify(items.slice(0, 8)))
  } catch {
    // Preview data URLs can exceed the local quota; the in-memory gallery still works.
  }
}

export function readActiveJob(): QueuedVideoJob | null {
  try {
    const raw = localStorage.getItem(ACTIVE_JOB_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as QueuedVideoJob
    if (!parsed?.request_id || !parsed.status_url || !parsed.response_url || !parsed.model) return null
    return parsed
  } catch {
    return null
  }
}

export function writeActiveJob(job: QueuedVideoJob) {
  try {
    localStorage.setItem(ACTIVE_JOB_KEY, JSON.stringify(job))
  } catch {
    // The in-memory poll still continues if the source photo cannot fit in localStorage.
  }
}

export function clearActiveJob() {
  localStorage.removeItem(ACTIVE_JOB_KEY)
}

export function readHashView(): { view: 'landing' | 'studio' | 'privacy' | 'terms'; anchor?: string } {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash.startsWith('/studio')) return { view: 'studio' }
  if (hash.startsWith('/privacy')) return { view: 'privacy' }
  if (hash.startsWith('/terms')) return { view: 'terms' }
  const anchor = hash.replace(/^\//, '')
  return { view: 'landing', anchor: anchor || undefined }
}

export function writeHash(view: 'landing' | 'studio' | 'privacy' | 'terms', anchor?: string) {
  if (view === 'landing') {
    window.location.hash = anchor ? `#/${anchor}` : '#/'
    return
  }
  window.location.hash = `#/${view}`
}
