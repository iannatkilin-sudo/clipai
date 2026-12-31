import { createClient, type Session } from '@supabase/supabase-js'

const FALLBACK_SUPABASE_URL = 'https://mlivogwfqvlfqjfnrnba.supabase.co'
const FALLBACK_SUPABASE_ANON_KEY = 'sb_publishable_-HaBQTH8tKRYJ1PGfdZ0_Q_cCfzTNSr'

function readEnv(name: 'SUPABASE_URL' | 'SUPABASE_ANON_KEY') {
  const viteName = `VITE_${name}` as const
  const nextName = `NEXT_PUBLIC_${name}` as const
  const env = import.meta.env as Record<string, string | undefined>
  return env[viteName] || env[nextName] || ''
}

const supabaseUrl = readEnv('SUPABASE_URL') || FALLBACK_SUPABASE_URL
const supabaseAnonKey = readEnv('SUPABASE_ANON_KEY') || FALLBACK_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: window.localStorage,
  },
})

export function isSignInError(message: string) {
  return /sign in to generate/i.test(message) || message === 'Sign in to generate.'
}

export async function ensureSession(): Promise<Session | null> {
  const current = await supabase.auth.getSession()
  const session = current.data.session
  if (!session?.access_token) return null
  const expiresAt = session.expires_at ?? 0
  if (expiresAt * 1000 > Date.now() + 30_000) return session

  const refreshed = await supabase.auth.refreshSession()
  return refreshed.data.session ?? session
}
