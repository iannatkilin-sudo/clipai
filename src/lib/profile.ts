import { supabase } from './supabase'

export const SIGNUP_CREDITS = 45

export type Profile = {
  id: string
  email: string
  credits: number
}

type ProfileRow = {
  id?: string
  email?: string | null
  credits?: number | string | null
}

function creditsFrom(row: ProfileRow) {
  const amount = Number(row.credits)
  return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0
}

function toProfile(userId: string, email: string | null | undefined, row: ProfileRow): Profile {
  return {
    id: userId,
    email: row.email || email || '',
    credits: creditsFrom(row),
  }
}

function profileError(error: { message?: string } | null | undefined, fallback: string) {
  const message = error?.message || fallback
  console.error(message)
  return new Error(message)
}

export async function fetchProfile(userId: string, email?: string | null): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw profileError(error, 'profiles select failed')
  if (data) return toProfile(userId, email, data as ProfileRow)

  const payload = { id: userId, email: email ?? null, credits: SIGNUP_CREDITS }
  const upserted = await supabase.from('profiles').upsert(payload).select('*').maybeSingle()
  if (upserted.error) throw profileError(upserted.error, 'profiles upsert failed')
  if (upserted.data) return toProfile(userId, email, upserted.data as ProfileRow)

  const again = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (again.error) throw profileError(again.error, 'profiles select failed')
  if (again.data) return toProfile(userId, email, again.data as ProfileRow)

  throw profileError(null, 'profiles row was not created')
}

export async function addProfileMinutes(userId: string, amount: number) {
  const profile = await fetchProfile(userId)
  const next = profile.credits + Math.max(0, Math.floor(amount))
  const { data, error } = await supabase
    .from('profiles')
    .update({ credits: next })
    .eq('id', userId)
    .select('*')
    .maybeSingle()
  if (error) throw profileError(error, 'profiles update failed')
  if (!data) throw profileError(null, 'profiles row was not updated')
  return toProfile(userId, profile.email, data as ProfileRow)
}

export async function spendProfileCredits(userId: string, amount: number, current: number) {
  if (current < amount) throw new Error('insufficient')
  const next = current - amount

  const { data, error } = await supabase
    .from('profiles')
    .update({ credits: next })
    .eq('id', userId)
    .gte('credits', amount)
    .select('*')
    .maybeSingle()

  if (error) throw profileError(error, 'profiles update failed')
  if (!data) throw new Error('insufficient')
  return toProfile(userId, null, data as ProfileRow)
}
