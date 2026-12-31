import type { Lang } from './types'

const LANG_KEY = 'clipai-lang'

export function readLang(): Lang {
  const value = localStorage.getItem(LANG_KEY)
  return value === 'en' || value === 'ru' ? value : 'ru'
}

export function writeLang(lang: Lang) {
  localStorage.setItem(LANG_KEY, lang)
}

export function readHashView(): { view: 'landing' | 'studio' | 'privacy' | 'terms' | 'refund'; anchor?: string } {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash.startsWith('/studio')) return { view: 'studio' }
  if (hash.startsWith('/privacy')) return { view: 'privacy' }
  if (hash.startsWith('/terms')) return { view: 'terms' }
  if (hash.startsWith('/refund')) return { view: 'refund' }
  const anchor = hash.replace(/^\//, '')
  return { view: 'landing', anchor: anchor || undefined }
}

export function writeHash(view: 'landing' | 'studio' | 'privacy' | 'terms' | 'refund', anchor?: string) {
  if (view === 'landing') {
    window.location.hash = anchor ? `#/${anchor}` : '#/'
    return
  }
  window.location.hash = `#/${view}`
}
