import { useEffect, useState } from 'react'
import { t } from './i18n'
import {
  findUserByEmail,
  isValidEmail,
  normalizeEmail,
  registerUser,
  resetUserPassword,
  signInUser,
} from './lib/localAuth'
import type { Lang } from './types'

export type AuthMode = 'signin' | 'signup' | 'reset'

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
  const [mode, setMode] = useState<AuthMode>(initialMode === 'reset' ? 'reset' : initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [resetOffer, setResetOffer] = useState(false)

  useEffect(() => {
    setMode(initialMode === 'reset' ? 'reset' : initialMode)
  }, [initialMode])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const switchMode = (next: AuthMode) => {
    setMode(next)
    setError('')
    setNotice('')
    setPassword('')
    setShowPassword(false)
    setResetOffer(false)
  }

  const startReset = () => {
    setError('')
    setNotice('')
    const nextEmail = normalizeEmail(email)
    if (!nextEmail) {
      setError(copy.authNeedEmail)
      return
    }
    if (!isValidEmail(nextEmail)) {
      setError(copy.authInvalidEmail)
      return
    }
    if (!findUserByEmail(nextEmail)) {
      setError(copy.authUnknownEmail)
      return
    }
    setPassword('')
    setShowPassword(false)
    setMode('reset')
  }

  const submit = () => {
    setError('')
    setNotice('')
    const nextEmail = normalizeEmail(email)

    if (!nextEmail) {
      setError(copy.authNeedEmail)
      return
    }
    if (!isValidEmail(nextEmail)) {
      setError(copy.authInvalidEmail)
      return
    }
    if (!password) {
      setError(mode === 'reset' ? copy.authNeedPassword : copy.authNeedFields)
      return
    }
    if (password.length < 6) {
      setError(copy.authPasswordShort)
      return
    }

    setBusy(true)
    try {
      if (mode === 'signup') {
        registerUser(nextEmail, password)
        onAuthed()
        return
      }
      if (mode === 'reset') {
        resetUserPassword(nextEmail, password)
        setNotice(copy.authPasswordUpdated)
        setPassword('')
        setMode('signin')
        return
      }
      signInUser(nextEmail, password)
      onAuthed()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : ''
      if (message === 'exists') {
        setError(copy.authExists)
        return
      }
      if (message === 'wrong-password') {
        setError(copy.authInvalid)
        setResetOffer(true)
        return
      }
      if (message === 'unknown') {
        setError(copy.authUnknownEmail)
        return
      }
      setError(copy.authInvalid)
    } finally {
      setBusy(false)
    }
  }

  const title =
    mode === 'signup' ? copy.authSignUpTitle : mode === 'reset' ? copy.authRecoverTitle : copy.authSignInTitle
  const lead = mode === 'reset' ? copy.authResetLead : hint || copy.authLead

  return (
    <div className="modal-backdrop">
      <div className="card modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="auth-close-x" type="button" onClick={onClose} aria-label={copy.close}>
          ✕
        </button>
        {mode !== 'reset' && <p className="auth-bonus">{copy.authBonus}</p>}
        <h2 id="auth-title">{title}</h2>
        <p className="muted">{lead}</p>
        {mode !== 'reset' && (
          <div className="tabs">
            <button className={mode === 'signin' ? 'active' : ''} type="button" onClick={() => switchMode('signin')}>
              {copy.authSignIn}
            </button>
            <button className={mode === 'signup' ? 'active' : ''} type="button" onClick={() => switchMode('signup')}>
              {copy.authSignUp}
            </button>
          </div>
        )}
        <form
          className="auth-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="field">
            <label htmlFor="auth-email">{copy.authEmail}</label>
            <input
              id="auth-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                setResetOffer(false)
              }}
              placeholder={copy.authEmailPlaceholder}
            />
          </div>
          <div className="field">
            <label htmlFor="auth-password">{mode === 'reset' ? copy.authNewPassword : copy.authPassword}</label>
            <div className="password-wrap">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' || mode === 'reset' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={copy.authPasswordPlaceholder}
              />
              <button
                className="password-eye"
                type="button"
                onClick={() => setShowPassword((open) => !open)}
                aria-label={showPassword ? copy.authHidePassword : copy.authShowPassword}
              >
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
          </div>
          {mode === 'signin' && (
            <button
              className={resetOffer ? 'btn btn-ghost' : 'auth-forgot text-link'}
              type="button"
              onClick={startReset}
            >
              {copy.authResetPassword}
            </button>
          )}
          {error && <div className="alert">{error}</div>}
          {notice && <div className="alert chosen-note">{notice}</div>}
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy
              ? copy.authWorking
              : mode === 'signup'
                ? copy.authCreateAccount
                : mode === 'reset'
                  ? copy.authResetPassword
                  : copy.authSignIn}
          </button>
        </form>
        {mode === 'reset' && (
          <button className="btn btn-ghost" type="button" onClick={() => switchMode('signin')}>
            {copy.authBackToSignIn}
          </button>
        )}
        <button className="btn btn-ghost" type="button" onClick={onClose}>
          {copy.close}
        </button>
      </div>
    </div>
  )
}

function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 3l18 18M10.6 10.6A3 3 0 0 0 12 15a3 3 0 0 0 2.4-4.4M9.9 5.2A10.8 10.8 0 0 1 12 5c6 0 9.5 7 9.5 7a16.7 16.7 0 0 1-3.2 3.8M6.1 6.1C3.8 7.8 2.5 12 2.5 12s3.5 7 9.5 7c1.4 0 2.7-.3 3.9-.8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}
