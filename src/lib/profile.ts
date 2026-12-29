import { supabase } from './supabase'

export const SIGNUP_CREDITS = 25

export type Profile = {
  id: string
  email: string
  credits: number
}

type ProfileRow = {
  id?: string
  user_id?: string
  email?: string | null
  credits?: number | string | null
  credit_balance?: number | string | null
  balance?: number | string | null
}

function creditsFrom(row: ProfileRow) {
  const value = row.credits ?? row.credit_balance ?? row.balance
  const amount = Number(value)
  return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0
}

function toProfile(userId: string, email: string | null | undefined, row: ProfileRow): Profile {
  return {
    id: userId,
    email: row.email || email || '',
    credits: creditsFrom(row),
  }
}

async function readProfileRow(userId: string) {
  const byId = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (!byId.error && byId.data) return byId.data as ProfileRow

  const byUserId = await supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle()
  if (byUserId.error) throw byUserId.error
  return (byUserId.data as ProfileRow | null) ?? null
}

export async function fetchProfile(userId: string, email?: string | null): Promise<Profile> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const row = await readProfileRow(userId)
    if (row) return toProfile(userId, email, row)
    await new Promise((resolve) => window.setTimeout(resolve, 220 * (attempt + 1)))
  }

  const payload = { id: userId, email: email ?? null, credits: SIGNUP_CREDITS }
  const inserted = await supabase.from('profiles').upsert(payload).select('*').maybeSingle()
  if (inserted.error) {
    const fallback = await supabase
      .from('profiles')
      .upsert({ user_id: userId, email: email ?? null, credits: SIGNUP_CREDITS })
      .select('*')
      .maybeSingle()
    if (fallback.error) throw fallback.error
    if (!fallback.data) throw new Error('profile-missing')
    return toProfile(userId, email, fallback.data as ProfileRow)
  }
  if (!inserted.data) throw new Error('profile-missing')
  return toProfile(userId, email, inserted.data as ProfileRow)
}

export async function spendProfileCredits(userId: string, amount: number, current: number) {
  if (current < amount) throw new Error('insufficient')
  const next = current - amount

  const byId = await supabase
    .from('profiles')
    .update({ credits: next })
    .eq('id', userId)
    .gte('credits', amount)
    .select('*')
    .maybeSingle()

  if (!byId.error && byId.data) return toProfile(userId, null, byId.data as ProfileRow)

  const byUserId = await supabase
    .from('profiles')
    .update({ credits: next })
    .eq('user_id', userId)
    .gte('credits', amount)
    .select('*')
    .maybeSingle()

  if (byUserId.error) throw byUserId.error
  if (!byUserId.data) throw new Error('insufficient')
  return toProfile(userId, null, byUserId.data as ProfileRow)
}
