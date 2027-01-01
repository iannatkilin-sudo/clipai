import type { PlanId } from '../types'
import {
  addLocalMinutes,
  readLocalUser,
  saveLocalPlan,
  spendLocalMinutes,
} from './localAuth'
import { supabase } from './supabase'

export const SIGNUP_MINUTES = 45

export type Profile = {
  id: string
  email: string
  plan: PlanId
  minutes: number
}

type ProfileRow = {
  id?: string
  email?: string | null
  plan?: string | null
  minutes_balance?: number | string | null
  credits?: number | string | null
}

let balanceColumn: 'minutes_balance' | 'credits' | null = null
let hasPlanColumn: boolean | null = null

function missingColumn(error: { message?: string } | null | undefined, column: string) {
  return Boolean(error?.message && error.message.toLowerCase().includes(column.toLowerCase()))
}

function minutesFrom(row: ProfileRow) {
  const raw = row.minutes_balance ?? row.credits
  const amount = Number(raw)
  return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0
}

function planFrom(value: string | null | undefined): PlanId {
  return value === 'starter' || value === 'pro' ? value : 'free'
}

function toProfile(userId: string, email: string | null | undefined, row: ProfileRow): Profile {
  return {
    id: userId,
    email: row.email || email || '',
    plan: planFrom(row.plan),
    minutes: minutesFrom(row),
  }
}

function profileError(error: { message?: string } | null | undefined, fallback: string) {
  const message = error?.message || fallback
  console.error(message)
  return new Error(message)
}

async function detectSchema() {
  if (balanceColumn && hasPlanColumn !== null) return

  const minutesProbe = await supabase.from('profiles').select('minutes_balance').limit(0)
  balanceColumn = minutesProbe.error && missingColumn(minutesProbe.error, 'minutes_balance') ? 'credits' : 'minutes_balance'
  if (minutesProbe.error && balanceColumn === 'minutes_balance') {
    throw profileError(minutesProbe.error, 'profiles schema probe failed')
  }

  const planProbe = await supabase.from('profiles').select('plan').limit(0)
  hasPlanColumn = !(planProbe.error && missingColumn(planProbe.error, 'plan'))
  if (planProbe.error && hasPlanColumn) {
    throw profileError(planProbe.error, 'profiles plan probe failed')
  }
}

function selectColumns() {
  const columns = ['id', 'email', balanceColumn ?? 'credits']
  if (hasPlanColumn) columns.push('plan')
  return columns.join(', ')
}

function balancePatch(amount: number): { minutes_balance: number } | { credits: number } {
  return balanceColumn === 'minutes_balance' ? { minutes_balance: amount } : { credits: amount }
}

export async function fetchProfile(userId: string, email?: string | null): Promise<Profile> {
  const local = readLocalUser(userId)
  if (local) {
    return {
      id: local.id,
      email: local.email || email || '',
      plan: local.plan,
      minutes: local.minutes,
    }
  }
  await detectSchema()
  const { data, error } = await supabase.from('profiles').select(selectColumns()).eq('id', userId).maybeSingle()
  if (error) throw profileError(error, 'profiles select failed')
  if (data) return toProfile(userId, email, data as ProfileRow)

  const payload: {
    id: string
    email: string | null
    minutes_balance?: number
    credits?: number
    plan?: string
  } = {
    id: userId,
    email: email ?? null,
  }
  if (balanceColumn === 'minutes_balance') payload.minutes_balance = SIGNUP_MINUTES
  else payload.credits = SIGNUP_MINUTES
  if (hasPlanColumn) payload.plan = 'free'

  const upserted = await supabase.from('profiles').upsert(payload).select(selectColumns()).maybeSingle()
  if (upserted.error) throw profileError(upserted.error, 'profiles upsert failed')
  if (upserted.data) return toProfile(userId, email, upserted.data as ProfileRow)

  const again = await supabase.from('profiles').select(selectColumns()).eq('id', userId).maybeSingle()
  if (again.error) throw profileError(again.error, 'profiles select failed')
  if (again.data) return toProfile(userId, email, again.data as ProfileRow)

  throw profileError(null, 'profiles row was not created')
}

export async function addProfileMinutes(userId: string, amount: number) {
  const local = addLocalMinutes(userId, amount)
  if (local) {
    return {
      id: local.id,
      email: local.email,
      plan: local.plan,
      minutes: local.minutes,
    }
  }
  const profile = await fetchProfile(userId)
  const next = profile.minutes + Math.max(0, Math.floor(amount))
  const { data, error } = await supabase
    .from('profiles')
    .update(balancePatch(next))
    .eq('id', userId)
    .select(selectColumns())
    .maybeSingle()
  if (error) throw profileError(error, 'profiles update failed')
  if (!data) throw profileError(null, 'profiles row was not updated')
  return toProfile(userId, profile.email, data as ProfileRow)
}

export async function spendProfileMinutes(userId: string, amount: number, current: number) {
  const local = spendLocalMinutes(userId, amount, current)
  if (local) {
    return {
      id: local.id,
      email: local.email,
      plan: local.plan,
      minutes: local.minutes,
    }
  }
  if (current < amount) throw new Error('insufficient')
  const next = current - amount
  const column = balanceColumn ?? 'credits'

  const { data, error } = await supabase
    .from('profiles')
    .update(balancePatch(next))
    .eq('id', userId)
    .gte(column, amount)
    .select(selectColumns())
    .maybeSingle()

  if (error) throw profileError(error, 'profiles update failed')
  if (!data) throw new Error('insufficient')
  return toProfile(userId, null, data as ProfileRow)
}

export async function saveProfilePlan(userId: string, plan: PlanId) {
  if (saveLocalPlan(userId, plan)) return
  await detectSchema()
  if (!hasPlanColumn) return
  const { error } = await supabase.from('profiles').update({ plan }).eq('id', userId)
  if (error) throw profileError(error, 'profiles plan update failed')
}

export const spendProfileCredits = spendProfileMinutes
export const SIGNUP_CREDITS = SIGNUP_MINUTES
