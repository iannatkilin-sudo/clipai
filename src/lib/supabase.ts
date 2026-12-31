import { createClient, type Session } from '@supabase/supabase-js'

const FALLBACK_SUPABASE_URL = 'https://mlivogwfqvlfqjfnrnba.supabase.co'
const FALLBACK_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1saXZvZ3dmcXZsZnFqZm5ybmJhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg1NDA2MzIsImV4cCI6MjExNDExNjYzMn0.mm1Ko2zrcEfZDVGq3ECsOql3wcnF0Z4OtsRTGciltNE'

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
