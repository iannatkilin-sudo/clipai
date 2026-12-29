import { useEffect, useState } from 'react'
import { t } from './i18n'
import { supabase } from './lib/supabase'
import type { Lang } from './types'

type AuthMode = 'signin' | 'signup'

export function AuthModal({
  lang,
  initialMode,
  hint,
  onClose,
  onAuthed,
}: {
  lang: Lang
  initialMode: AuthMode
  hint?: string
  onClose: () => void
  onAuthed: () => void
}) {
  const copy = t(lang)
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async () => {
    setError('')
    setNotice('')
    const nextEmail = email.trim()
    if (!nextEmail || !password) {
      setError(copy.authNeedFields)
      return
    }
    if (password.length < 6) {
      setError(copy.authPasswordShort)
      return
    }

    setBusy(true)
    try {
      if (mode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: nextEmail,
          password,
        })
        if (signUpError) throw signUpError
        if (!data.session) {
          setNotice(copy.authConfirmEmail)
          return
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: nextEmail,
          password,
        })
        if (signInError) throw signInError
      }
      onAuthed()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : copy.authFailed
      setError(mapAuthError(message, copy))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="card modal auth-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
      >
        <p className="auth-bonus">{copy.authBonus}</p>
        <h2 id="auth-title">{mode === 'signup' ? copy.authSignUpTitle : copy.authSignInTitle}</h2>
        <p className="muted">{hint || copy.authLead}</p>
        <div className="tabs">
          <button
            className={mode === 'signin' ? 'active' : ''}
            type="button"
            onClick={() => {
              setMode('signin')
              setError('')
              setNotice('')
            }}
          >
            {copy.authSignIn}
          </button>
          <button
            className={mode === 'signup' ? 'active' : ''}
            type="button"
            onClick={() => {
              setMode('signup')
              setError('')
              setNotice('')
            }}
          >
            {copy.authSignUp}
          </button>
        </div>
        <form
          className="auth-form"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="field">
            <label htmlFor="auth-email">{copy.authEmail}</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={copy.authEmailPlaceholder}
            />
          </div>
          <div className="field">
            <label htmlFor="auth-password">{copy.authPassword}</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={copy.authPasswordPlaceholder}
            />
          </div>
          {error && <div className="alert">{error}</div>}
          {notice && <div className="alert chosen-note">{notice}</div>}
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? copy.authWorking : mode === 'signup' ? copy.authCreateAccount : copy.authSignIn}
          </button>
        </form>
        <button className="btn btn-ghost" type="button" onClick={onClose}>
          {copy.close}
        </button>
      </div>
    </div>
  )
}

function mapAuthError(
  message: string,
  copy: ReturnType<typeof t>,
) {
  const text = message.toLowerCase()
  if (text.includes('invalid login') || text.includes('invalid credentials')) return copy.authInvalid
  if (text.includes('already registered') || text.includes('already been registered')) return copy.authExists
  if (text.includes('email not confirmed')) return copy.authConfirmEmail
  if (text.includes('password')) return copy.authPasswordShort
  return copy.authFailed
}
