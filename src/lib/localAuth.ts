import type { PlanId } from '../types'

export const USERS_KEY = 'klipmy_users'
export const SESSION_KEY = 'klipmy_current_user'
export const AUTH_EVENT = 'klipmy-auth'
export const SIGNUP_MINUTES = 45

export type StoredUser = {
  id: string
  email: string
  password: string
  minutes: number
  plan: PlanId
}

export type SessionUser = {
  id: string
  email: string
  minutes: number
  plan: PlanId
}

function emitAuth() {
  window.dispatchEvent(new Event(AUTH_EVENT))
}

function isPlan(value: unknown): value is PlanId {
  return value === 'free' || value === 'starter' || value === 'pro'
}

function asUser(value: unknown): StoredUser | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Partial<StoredUser>
  if (typeof row.id !== 'string' || typeof row.email !== 'string' || typeof row.password !== 'string') return null
  const minutes = Number(row.minutes)
  return {
    id: row.id,
    email: row.email,
    password: row.password,
    minutes: Number.isFinite(minutes) ? Math.max(0, Math.floor(minutes)) : 0,
    plan: isPlan(row.plan) ? row.plan : 'free',
  }
}

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase()
}

export function isValidEmail(value: string) {
  const email = normalizeEmail(value)
  return email.includes('@') && email.includes('.')
}

function readUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    if (!Array.isArray(parsed)) return []
    return parsed.map(asUser).filter((user): user is StoredUser => Boolean(user))
  } catch {
    return []
  }
}

function writeUsers(users: StoredUser[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users))
}

function toSession(user: StoredUser): SessionUser {
  return {
    id: user.id,
    email: user.email,
    minutes: user.minutes,
    plan: user.plan,
  }
}

function writeSession(user: StoredUser | null) {
  if (!user) {
    localStorage.removeItem(SESSION_KEY)
    return
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(toSession(user)))
  localStorage.setItem('clipai-plan', user.plan)
}

export function readSession(): SessionUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SessionUser>
    if (typeof parsed.id !== 'string' || typeof parsed.email !== 'string') return null
    const user = readUsers().find((item) => item.id === parsed.id)
    if (!user) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
    return toSession(user)
  } catch {
    return null
  }
}

export function readLocalUser(userId: string) {
  return readUsers().find((user) => user.id === userId) ?? null
}

export function findUserByEmail(email: string) {
  const nextEmail = normalizeEmail(email)
  return readUsers().find((user) => user.email === nextEmail) ?? null
}

export function registerUser(email: string, password: string) {
  const nextEmail = normalizeEmail(email)
  const users = readUsers()
  if (users.some((user) => user.email === nextEmail)) {
    throw new Error('exists')
  }
  const user: StoredUser = {
    id: `local-${crypto.randomUUID()}`,
    email: nextEmail,
    password,
    minutes: SIGNUP_MINUTES,
    plan: 'free',
  }
  writeUsers([...users, user])
  writeSession(user)
  emitAuth()
  return toSession(user)
}

export function signInUser(email: string, password: string) {
  const user = findUserByEmail(email)
  if (!user || user.password !== password) {
    throw new Error(user ? 'wrong-password' : 'invalid')
  }
  writeSession(user)
  emitAuth()
  return toSession(user)
}

export function resetUserPassword(email: string, password: string) {
  const nextEmail = normalizeEmail(email)
  const users = readUsers()
  const index = users.findIndex((user) => user.email === nextEmail)
  if (index < 0) throw new Error('unknown')
  const next = { ...users[index], password }
  users[index] = next
  writeUsers(users)
  const session = readSession()
  if (session?.id === next.id) writeSession(next)
  emitAuth()
  return toSession(next)
}

export function signOutUser() {
  writeSession(null)
  emitAuth()
}

export function updateLocalMinutes(userId: string, minutes: number) {
  const users = readUsers()
  const index = users.findIndex((user) => user.id === userId)
  if (index < 0) return null
  const next = { ...users[index], minutes: Math.max(0, Math.floor(minutes)) }
  users[index] = next
  writeUsers(users)
  const session = readSession()
  if (session?.id === userId) writeSession(next)
  emitAuth()
  return next
}

export function addLocalMinutes(userId: string, amount: number) {
  const user = readLocalUser(userId)
  if (!user) return null
  return updateLocalMinutes(userId, user.minutes + Math.max(0, Math.floor(amount)))
}

export function spendLocalMinutes(userId: string, amount: number, current: number) {
  const user = readLocalUser(userId)
  if (!user) return null
  if (user.minutes < amount || current < amount) throw new Error('insufficient')
  return updateLocalMinutes(userId, user.minutes - amount)
}

export function saveLocalPlan(userId: string, plan: PlanId) {
  const users = readUsers()
  const index = users.findIndex((user) => user.id === userId)
  if (index < 0) return null
  const next = { ...users[index], plan }
  users[index] = next
  writeUsers(users)
  const session = readSession()
  if (session?.id === userId) writeSession(next)
  emitAuth()
  return next
}
