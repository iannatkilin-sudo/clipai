import { useEffect, useMemo, useRef, useState } from 'react'
import { AuthModal } from './AuthModal'
import { MODELS, PLANS, formatPrice, planPrice, t } from './i18n'
import { fetchProfile, spendProfileCredits } from './lib/profile'
import { supabase } from './lib/supabase'
import { downloadResult, renderPreview, samplePhotoUrl } from './media'
import { buildShortScript, enhancePrompt, promptLanguage } from './prompt'
import { readGallery, readHashView, readLang, writeGallery, writeHash, writeLang } from './storage'
import type {
  Aspect,
  BillPeriod,
  Billing,
  CryptoNet,
  Duration,
  GalleryItem,
  Lang,
  ModelId,
  PayTab,
  PlanId,
  StudioMode,
  View,
} from './types'

const GENERATE_COST = 10
const RENDER_MS = 3000
const SHORT_RENDER_MS = 4200

function modelsFor(mode: StudioMode) {
  return MODELS.filter((model) => model.modes.includes(mode))
}

function sceneStep(progress: number) {
  if (progress < 34) return 0
  if (progress < 67) return 1
  return 2
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => readLang())
  const [credits, setCredits] = useState(0)
  const [view, setView] = useState<View>(() => readHashView().view)
  const [menuOpen, setMenuOpen] = useState(false)
  const [heroPrompt, setHeroPrompt] = useState('')
  const [heroNote, setHeroNote] = useState('')
  const [example, setExample] = useState(0)
  const [billing, setBilling] = useState<Billing>('pack')
  const [period, setPeriod] = useState<BillPeriod>('yearly')
  const [payPlan, setPayPlan] = useState<PlanId | null>(null)
  const [studioPrompt, setStudioPrompt] = useState('')
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState('')
  const [authReady, setAuthReady] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [profileError, setProfileError] = useState('')
  const copy = t(lang)

  const openAuth = (mode: 'signin' | 'signup' = 'signin') => {
    setAuthMode(mode)
    setAuthOpen(true)
    setMenuOpen(false)
  }

  useEffect(() => {
    let active = true

    const applySession = async (nextUserId: string | null, email: string) => {
      if (!active) return
      setUserId(nextUserId)
      setUserEmail(email)
      if (!nextUserId) {
        setCredits(0)
        setProfileError('')
        setAuthReady(true)
        return
      }
      setProfileError('')
      try {
        const profile = await fetchProfile(nextUserId, email)
        if (!active) return
        setCredits(profile.credits)
        if (profile.email) setUserEmail(profile.email)
      } catch (caught) {
        if (!active) return
        const message = caught instanceof Error ? caught.message : String(caught)
        console.error(message)
        setCredits(0)
        setProfileError(message)
      }
      if (active) setAuthReady(true)
    }

    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user
      void applySession(user?.id ?? null, user?.email ?? '')
    })

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user
      void applySession(user?.id ?? null, user?.email ?? '')
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [lang])

  useEffect(() => {
    const copy = t(lang)
    document.documentElement.lang = lang
    document.title = copy.pageTitle
    const description = document.querySelector('meta[name="description"]')
    if (description) description.setAttribute('content', copy.pageDescription)
    writeLang(lang)
    setHeroNote('')
  }, [lang])

  useEffect(() => {
    const onHash = () => {
      const next = readHashView()
      setView(next.view)
      if (next.view === 'landing' && next.anchor) {
        window.setTimeout(() => {
          document.getElementById(next.anchor!)?.scrollIntoView({ behavior: 'smooth' })
        }, 40)
      }
    }
    window.addEventListener('hashchange', onHash)
    onHash()
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (next: View, anchor?: string) => {
    setMenuOpen(false)
    writeHash(next, anchor)
    setView(next)
    if (next === 'landing' && anchor) {
      window.setTimeout(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' })
      }, 40)
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const openStudio = (prompt = '') => {
    if (prompt) setStudioPrompt(prompt)
    go('studio')
  }

  const enhanceHero = () => {
    if (!heroPrompt.trim()) {
      setHeroNote(copy.enhanceNeed)
      return
    }
    setHeroPrompt(enhancePrompt(heroPrompt, promptLanguage(heroPrompt, lang)))
    setHeroNote(copy.enhancedNote)
  }

  return (
    <div className="app-shell">
      <header className="header">
        <div className="container header-inner">
          <button className="logo text-link" onClick={() => go('landing')} aria-label={copy.brand}>
            <span className="logo-mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="6" fill="#06B6D4" />
                <path d="M6.4 5.2v5.6L11.2 8 6.4 5.2z" fill="#F8FAFC" />
              </svg>
            </span>
            {copy.brand}
          </button>
          <nav className="nav" aria-label={copy.navLabel}>
            <button onClick={() => go('landing', 'features')}>{copy.navFeatures}</button>
            <button onClick={() => go('landing', 'models')}>{copy.navModels}</button>
            <button onClick={() => go('landing', 'pricing')}>{copy.navPricing}</button>
            <button onClick={() => go('studio')}>{copy.navStudio}</button>
          </nav>
          <div className="header-actions">
            <div className="lang-switch" role="group" aria-label={copy.langLabel}>
              <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
                {copy.langEn}
              </button>
              <span aria-hidden="true">|</span>
              <button className={lang === 'ru' ? 'active' : ''} onClick={() => setLang('ru')}>
                {copy.langRu}
              </button>
            </div>
            {userId ? (
              <>
                <span className="user-email" title={userEmail}>
                  {userEmail}
                </span>
                <span className="credit-badge">{copy.creditBadge(credits)}</span>
                <button
                  className="btn btn-ghost sign-out"
                  onClick={() => {
                    void supabase.auth.signOut()
                  }}
                >
                  {copy.authSignOut}
                </button>
              </>
            ) : (
              <button className="btn btn-ghost auth-open" onClick={() => openAuth('signin')}>
                {copy.authOpen}
              </button>
            )}
            <button className="btn btn-primary start-free" onClick={() => openStudio()}>
              {copy.startFree}
            </button>
            <button
              className="menu-toggle"
              aria-expanded={menuOpen}
              aria-label={copy.menu}
              onClick={() => setMenuOpen((open) => !open)}
            >
              ☰
            </button>
          </div>
        </div>
        <div className={`container mobile-panel ${menuOpen ? 'open' : ''}`}>
          <div className="nav-mobile">
            <button className="btn btn-ghost" onClick={() => go('landing', 'features')}>
              {copy.navFeatures}
            </button>
            <button className="btn btn-ghost" onClick={() => go('landing', 'models')}>
              {copy.navModels}
            </button>
            <button className="btn btn-ghost" onClick={() => go('landing', 'pricing')}>
              {copy.navPricing}
            </button>
            <button className="btn btn-ghost" onClick={() => go('studio')}>
              {copy.navStudio}
            </button>
            {userId ? (
              <button
                className="btn btn-ghost"
                onClick={() => {
                  void supabase.auth.signOut()
                  setMenuOpen(false)
                }}
              >
                {copy.authSignOut}
              </button>
            ) : (
              <button className="btn btn-ghost" onClick={() => openAuth('signup')}>
                {copy.authOpen}
              </button>
            )}
            <button className="btn btn-primary" onClick={() => openStudio()}>
              {copy.startFree}
            </button>
          </div>
        </div>
      </header>

      {profileError && (
        <div className="container">
          <div className="alert profile-toast" role="alert">
            {profileError}
          </div>
        </div>
      )}

      <main>
        {view === 'landing' && (
          <Landing
            lang={lang}
            heroPrompt={heroPrompt}
            setHeroPrompt={setHeroPrompt}
            heroNote={heroNote}
            setHeroNote={setHeroNote}
            example={example}
            setExample={setExample}
            billing={billing}
            setBilling={setBilling}
            period={period}
            setPeriod={setPeriod}
            onCreate={() => openStudio(heroPrompt.trim())}
            onEnhance={enhanceHero}
            onPay={setPayPlan}
          />
        )}
        {view === 'studio' && (
          <Studio
            lang={lang}
            credits={credits}
            setCredits={setCredits}
            prompt={studioPrompt}
            setPrompt={setStudioPrompt}
            userId={userId}
            authReady={authReady}
            profileError={profileError}
            onRequireAuth={() => openAuth('signup')}
          />
        )}
        {(view === 'privacy' || view === 'terms') && <Legal lang={lang} kind={view} onBack={() => go('landing')} />}
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <div className="logo">{copy.brand}</div>
            <p className="muted">{copy.footerTag}</p>
          </div>
          <div className="footer-links">
            <button onClick={() => go('landing', 'features')}>{copy.navFeatures}</button>
            <button onClick={() => go('landing', 'models')}>{copy.navModels}</button>
            <button onClick={() => go('landing', 'pricing')}>{copy.navPricing}</button>
            <button onClick={() => go('studio')}>{copy.navStudio}</button>
          </div>
          <div className="footer-links">
            <button onClick={() => go('privacy')}>{copy.privacy}</button>
            <button onClick={() => go('terms')}>{copy.terms}</button>
            <span className="muted">
              {copy.support}: {copy.supportEmail}
            </span>
            <span className="muted">{copy.supportHours}</span>
          </div>
        </div>
      </footer>

      {payPlan && (
        <PayModal lang={lang} planId={payPlan} billing={billing} period={period} onClose={() => setPayPlan(null)} />
      )}
      {authOpen && (
        <AuthModal
          lang={lang}
          initialMode={authMode}
          onClose={() => setAuthOpen(false)}
          onAuthed={() => setAuthOpen(false)}
        />
      )}
    </div>
  )
}

function Landing({
  lang,
  heroPrompt,
  setHeroPrompt,
  heroNote,
  setHeroNote,
  example,
  setExample,
  billing,
  setBilling,
  period,
  setPeriod,
  onCreate,
  onEnhance,
  onPay,
}: {
  lang: Lang
  heroPrompt: string
  setHeroPrompt: (value: string) => void
  heroNote: string
  setHeroNote: (value: string) => void
  example: number
  setExample: (value: number) => void
  billing: Billing
  setBilling: (value: Billing) => void
  period: BillPeriod
  setPeriod: (value: BillPeriod) => void
  onCreate: () => void
  onEnhance: () => void
  onPay: (plan: PlanId) => void
}) {
  const copy = t(lang)
  const examples = [copy.exampleProduct, copy.exampleReels, copy.example3d, copy.exampleAvatar]

  return (
    <div className="container">
      <section className="hero">
        <div>
          <span className="kicker">{copy.heroKicker}</span>
          <h1 className="hero-title">{copy.heroTitle}</h1>
          <p className="lead">{copy.heroSubtitle}</p>
          <form
            className="prompt-bar"
            onSubmit={(event) => {
              event.preventDefault()
              onCreate()
            }}
          >
            <input
              value={heroPrompt}
              onChange={(event) => {
                setHeroPrompt(event.target.value)
                setHeroNote('')
              }}
              placeholder={copy.heroPlaceholder}
              aria-label={copy.promptLabel}
            />
            <div className="prompt-actions">
              <button className="btn btn-magic" type="button" onClick={onEnhance}>
                {copy.enhancePrompt}
              </button>
              <button className="btn btn-primary" type="submit">
                {copy.createVideo}
              </button>
            </div>
          </form>
          {heroNote && <p className="enhance-note">{heroNote}</p>}
        </div>
        <div className="card player">
          <div className="player-stage">
            <PreviewScene index={example} />
            <div className="scene-label">{examples[example]}</div>
          </div>
          <div className="player-meta">
            <strong>{copy.playerTitle}</strong>
            <p>{copy.playerHint}</p>
          </div>
          <div className="example-tabs">
            {examples.map((label, index) => (
              <button
                key={label}
                className={example === index ? 'active' : ''}
                onClick={() => setExample(index)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="features">
        <h2>{copy.featuresTitle}</h2>
        <p className="lead">{copy.featuresLead}</p>
        <div className="grid-4">
          <article className="card feature-card">
            <h3>{copy.featureShortTitle}</h3>
            <p>{copy.featureShortBody}</p>
          </article>
          <article className="card feature-card">
            <h3>{copy.featureEnhanceTitle}</h3>
            <p>{copy.featureEnhanceBody}</p>
          </article>
          <article className="card feature-card">
            <h3>{copy.featurePhotoTitle}</h3>
            <p>{copy.featurePhotoBody}</p>
          </article>
          <article className="card feature-card">
            <h3>{copy.featureVoiceTitle}</h3>
            <p>{copy.featureVoiceBody}</p>
          </article>
        </div>
      </section>

      <section className="section" id="models">
        <h2>{copy.modelsTitle}</h2>
        <p className="lead">{copy.modelsLead}</p>
        <div className="grid-4">
          {MODELS.map((model) => (
            <article className="card model-card" key={model.id}>
              <h3>{copy[model.nameKey]}</h3>
              <p>{copy[model.bodyKey]}</p>
              <div className="tags">
                <span className="tag tag-speed">{copy[model.speed]}</span>
                <span className="tag tag-cost">{copy.costLabel(model.cost)}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="section" id="pricing">
        <h2>{copy.pricingTitle}</h2>
        <p className="lead">{copy.pricingLead}</p>
        <div className="billing-toggle" role="group" aria-label={copy.pricingTitle}>
          <button className={billing === 'pack' ? 'active' : ''} onClick={() => setBilling('pack')}>
            {copy.pack}
          </button>
          <button className={billing === 'subscription' ? 'active' : ''} onClick={() => setBilling('subscription')}>
            {copy.subscription}
          </button>
        </div>
        {billing === 'subscription' && (
          <div className="period-toggle" role="group" aria-label={copy.subscription}>
            <button className={period === 'monthly' ? 'active' : ''} onClick={() => setPeriod('monthly')}>
              {copy.monthly}
            </button>
            <button className={period === 'yearly' ? 'active' : ''} onClick={() => setPeriod('yearly')}>
              {copy.yearly}
            </button>
          </div>
        )}
        <div className="grid-3">
          {PLANS.map((plan) => {
            const price = planPrice(plan.price, billing, period)
            const unit = billing === 'pack' ? copy.once : copy.perMonth
            return (
              <article className={`card plan-card ${plan.featured ? 'featured' : ''}`} key={plan.id}>
                {plan.featured && <span className="kicker">{copy.featured}</span>}
                <h3>{copy[plan.nameKey]}</h3>
                <p className="price">
                  {formatPrice(price, lang)}
                  <span className="muted price-unit">{unit}</span>
                </p>
                {billing === 'subscription' && period === 'yearly' && <p className="muted">{copy.billedYearly}</p>}
                <p>{copy[plan.creditsKey]}</p>
                <p>{copy[plan.useKey]}</p>
                <button className="btn btn-primary" onClick={() => onPay(plan.id)}>
                  {copy.pay}
                </button>
              </article>
            )
          })}
        </div>
      </section>
    </div>
  )
}

function PreviewScene({ index }: { index: number }) {
  if (index === 1) {
    return (
      <div className="scene">
        <div className="phone">
          <div className="phone-screen" />
        </div>
      </div>
    )
  }
  if (index === 2) {
    return (
      <div className="scene">
        <div className="orbit">
          <span />
          <span />
          <span />
        </div>
      </div>
    )
  }
  if (index === 3) {
    return (
      <div className="scene">
        <div className="avatar" />
      </div>
    )
  }
  return (
    <div className="scene">
      <div className="product-bottle" />
    </div>
  )
}

function Studio({
  lang,
  credits,
  setCredits,
  prompt,
  setPrompt,
  userId,
  authReady,
  profileError,
  onRequireAuth,
}: {
  lang: Lang
  credits: number
  setCredits: (value: number | ((current: number) => number)) => void
  prompt: string
  setPrompt: (value: string) => void
  userId: string | null
  authReady: boolean
  profileError: string
  onRequireAuth: () => void
}) {
  const copy = t(lang)
  const [mode, setMode] = useState<StudioMode>('short')
  const available = useMemo(() => modelsFor(mode), [mode])
  const [model, setModel] = useState<ModelId>(available[0].id)
  const [aspect, setAspect] = useState<Aspect>('9:16')
  const [duration, setDuration] = useState<Duration>('5s')
  const [photoUrl, setPhotoUrl] = useState<string>()
  const [photoName, setPhotoName] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<'prompt' | 'photo' | 'credits' | 'enhance' | 'spend' | ''>('')
  const [spendError, setSpendError] = useState('')
  const [enhanceNote, setEnhanceNote] = useState('')
  const [gallery, setGallery] = useState<GalleryItem[]>(() => readGallery())
  const [activeId, setActiveId] = useState<string | null>(gallery[0]?.id ?? null)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    if (!available.some((item) => item.id === model)) {
      setModel(available[0].id)
    }
  }, [available, model])

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current)
    }
  }, [])

  useEffect(() => {
    if (photoName === 'sample') setPhotoUrl(samplePhotoUrl(lang))
    setEnhanceNote('')
  }, [lang, photoName])

  const active = gallery.find((item) => item.id === activeId) ?? gallery[0]
  const scenes = [copy.scene1, copy.scene2, copy.scene3]
  const currentScene = sceneStep(progress)

  const changeMode = (next: StudioMode) => {
    setMode(next)
    if (next === 'short') setAspect('9:16')
    setError('')
  }

  const onFile = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setPhotoUrl(String(reader.result))
      setPhotoName(file.name)
      setError('')
    }
    reader.readAsDataURL(file)
  }

  const enhance = () => {
    if (!prompt.trim()) {
      setError('enhance')
      setEnhanceNote('')
      return
    }
    setPrompt(enhancePrompt(prompt, promptLanguage(prompt, lang)))
    setError('')
    setEnhanceNote(copy.enhancedNote)
  }

  const generate = async () => {
    setError('')
    setSpendError('')
    setEnhanceNote('')
    if (busy) return
    if (!prompt.trim()) {
      setError('prompt')
      return
    }
    if (mode === 'i2v' && !photoUrl) {
      setError('photo')
      return
    }
    if (!userId) {
      onRequireAuth()
      return
    }
    if (credits < GENERATE_COST) {
      setError('credits')
      return
    }

    try {
      const profile = await spendProfileCredits(userId, GENERATE_COST, credits)
      setCredits(profile.credits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      if (message === 'insufficient') {
        setError('credits')
        return
      }
      console.error(message)
      setError('spend')
      setSpendError(message)
      return
    }

    const renderMs = mode === 'short' ? SHORT_RENDER_MS : RENDER_MS
    setBusy(true)
    setProgress(8)
    const started = Date.now()
    timer.current = window.setInterval(() => {
      const ratio = Math.min(1, (Date.now() - started) / renderMs)
      setProgress(Math.max(8, Math.round(ratio * 100)))
    }, 80)

    await new Promise((resolve) => window.setTimeout(resolve, renderMs))
    if (timer.current) window.clearInterval(timer.current)

    const script = mode === 'short' ? buildShortScript(prompt.trim(), lang) : undefined
    const previewUrl = await renderPreview({
      prompt: prompt.trim(),
      mode,
      aspect,
      lang,
      sourceUrl: mode === 'i2v' ? photoUrl : undefined,
    })
    const item: GalleryItem = {
      id: `${Date.now()}`,
      createdAt: Date.now(),
      mode,
      model,
      prompt: prompt.trim(),
      aspect,
      duration,
      previewUrl,
      sourceName: photoName,
      script,
    }
    const nextGallery = [item, ...gallery].slice(0, 12)
    setGallery(nextGallery)
    writeGallery(nextGallery)
    setActiveId(item.id)
    setProgress(100)
    setBusy(false)
  }

  const repeat = (item: GalleryItem) => {
    setPrompt(item.prompt)
    setMode(item.mode)
    setModel(item.model)
    setAspect(item.aspect)
    setDuration(item.duration)
    setError('')
    setEnhanceNote('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="container studio-layout">
      <section className="card settings">
        <h1>{copy.studioTitle}</h1>
        <p className="muted">{copy.studioLead}</p>
        <div className="field">
          <label htmlFor="mode">{copy.modeLabel}</label>
          <select id="mode" value={mode} onChange={(event) => changeMode(event.target.value as StudioMode)}>
            <option value="short">{copy.modeShort}</option>
            <option value="t2v">{copy.modeT2v}</option>
            <option value="i2v">{copy.modeI2v}</option>
            <option value="t2i">{copy.modeT2i}</option>
            <option value="voice">{copy.modeVoice}</option>
          </select>
        </div>
        {available.length > 0 && (
          <div className="field">
            <label htmlFor="model">{copy.modelLabel}</label>
            <select id="model" value={model} onChange={(event) => setModel(event.target.value as ModelId)}>
              {available.map((item) => (
                <option key={item.id} value={item.id}>
                  {copy[item.nameKey]}
                </option>
              ))}
            </select>
          </div>
        )}
        {mode !== 'voice' && (
          <div className="field">
            <label htmlFor="aspect">{copy.aspectLabel}</label>
            <select id="aspect" value={aspect} onChange={(event) => setAspect(event.target.value as Aspect)}>
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="duration">{copy.durationLabel}</label>
          <select id="duration" value={duration} onChange={(event) => setDuration(event.target.value as Duration)}>
            <option value="5s">{copy.duration5}</option>
            <option value="10s">{copy.duration10}</option>
          </select>
        </div>
        {mode === 'i2v' && (
          <div className="field">
            <label>{copy.modeI2v}</label>
            <div className="photo-row">
              <label className="btn btn-ghost">
                {copy.uploadPhoto}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => onFile(event.target.files?.[0])}
                />
              </label>
              <button
                className="btn btn-ghost"
                type="button"
                onClick={() => {
                  setPhotoUrl(samplePhotoUrl(lang))
                  setPhotoName('sample')
                  setError('')
                }}
              >
                {copy.useSample}
              </button>
            </div>
            {photoUrl && (
              <>
                <img className="photo-preview" src={photoUrl} alt={photoName || copy.sampleReady} />
                <p className="muted">{photoName === 'sample' ? copy.sampleReady : copy.photoReady}</p>
              </>
            )}
          </div>
        )}
        <div className="field">
          <label htmlFor="prompt">{copy.promptLabel}</label>
          <textarea
            id="prompt"
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value)
              setEnhanceNote('')
            }}
            placeholder={copy.promptPlaceholder}
          />
        </div>
        <button className="btn btn-magic" type="button" disabled={busy} onClick={enhance} style={{ marginBottom: 12 }}>
          {copy.enhancePrompt}
        </button>
        {enhanceNote && <p className="enhance-note">{enhanceNote}</p>}
        {error === 'enhance' && <div className="alert">{copy.enhanceNeed}</div>}
        {error === 'prompt' && <div className="alert">{copy.needPrompt}</div>}
        {error === 'photo' && <div className="alert">{copy.needPhoto}</div>}
        {profileError && <div className="alert">{profileError}</div>}
        {error === 'spend' && <div className="alert">{spendError || copy.authSpendError}</div>}
        {(error === 'credits' || (Boolean(userId) && credits < GENERATE_COST && !error)) && (
          <div className="alert">{copy.insufficient}</div>
        )}
        <button
          className="btn btn-primary"
          disabled={busy || !authReady || (Boolean(userId) && credits < GENERATE_COST)}
          onClick={() => void generate()}
        >
          {busy ? copy.generating : copy.generate}
        </button>
      </section>

      <section className="card workspace">
        <h2>{copy.workspaceTitle}</h2>
        {busy && (
          <>
            <p className="muted">
              {mode === 'short' ? copy.sceneProgress : copy.progressLabel}: {progress}%
            </p>
            <div className="progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <span style={{ width: `${progress}%` }} />
            </div>
            {mode === 'short' && (
              <ol className="scene-steps">
                {scenes.map((label, index) => {
                  const state = index < currentScene || progress === 100 ? 'done' : index === currentScene ? 'active' : ''
                  const status = state === 'done' ? copy.sceneDone : state === 'active' ? copy.sceneActive : copy.scenePending
                  return (
                    <li key={label} className={state}>
                      <span>{label}</span>
                      <strong>{status}</strong>
                    </li>
                  )
                })}
              </ol>
            )}
          </>
        )}
        {!busy && !active && <p className="muted">{copy.workspaceIdle}</p>}
        {active && !busy && (
          <>
            <div className="result-frame">
              <img src={active.previewUrl} alt={active.prompt} />
            </div>
            <p>
              <strong>{copy.resultDemo}</strong> · {active.prompt}
            </p>
            {active.script && (
              <>
                <h3>{copy.scriptTitle}</h3>
                <p className="script-block">{active.script}</p>
              </>
            )}
            <div className="gallery-actions">
              <button className="btn btn-primary" onClick={() => void downloadResult(active)}>
                {active.mode === 't2i' ? copy.downloadPng : copy.downloadMp4}
              </button>
              <button className="btn btn-ghost" onClick={() => repeat(active)}>
                {copy.repeat}
              </button>
            </div>
          </>
        )}

        <h3>{copy.galleryTitle}</h3>
        {gallery.length === 0 && <p className="muted">{copy.galleryEmpty}</p>}
        <div className="gallery">
          {gallery.map((item) => (
            <article className="card gallery-item" key={item.id}>
              <button className="text-link" onClick={() => setActiveId(item.id)} style={{ padding: 0, width: '100%' }}>
                <img src={item.previewUrl} alt={item.prompt} />
              </button>
              <p className="muted">{item.prompt}</p>
              <div className="gallery-actions">
                <button className="btn btn-ghost" onClick={() => void downloadResult(item)}>
                  {item.mode === 't2i' ? copy.downloadPng : copy.downloadMp4}
                </button>
                <button className="btn btn-ghost" onClick={() => repeat(item)}>
                  {copy.repeat}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

function PayModal({
  lang,
  planId,
  billing,
  period,
  onClose,
}: {
  lang: Lang
  planId: PlanId
  billing: Billing
  period: BillPeriod
  onClose: () => void
}) {
  const copy = t(lang)
  const plan = PLANS.find((item) => item.id === planId)!
  const price = planPrice(plan.price, billing, period)
  const unit = billing === 'pack' ? copy.once : copy.perMonth
  const [tab, setTab] = useState<PayTab>('card')
  const [net, setNet] = useState<CryptoNet>('bep20')
  const [chosen, setChosen] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <h2>{copy.payTitle}</h2>
        <p className="muted">
          {copy[plan.nameKey]} · {formatPrice(price, lang)} {unit}
          {billing === 'subscription' ? ` · ${period === 'yearly' ? copy.yearly : copy.monthly}` : ` · ${copy.pack}`}
        </p>
        <p className="muted">{copy.payLead}</p>
        <div className="tabs">
          <button
            className={tab === 'card' ? 'active' : ''}
            onClick={() => {
              setTab('card')
              setChosen('')
            }}
          >
            {copy.tabCard}
          </button>
          <button
            className={tab === 'crypto' ? 'active' : ''}
            onClick={() => {
              setTab('crypto')
              setChosen('')
            }}
          >
            {copy.tabCrypto}
          </button>
        </div>
        {tab === 'card' ? (
          <>
            <strong>{copy.cardHint}</strong>
            <p className="muted">{copy.cardBody}</p>
          </>
        ) : (
          <>
            <strong>{copy.cryptoHint}</strong>
            <p className="muted">{copy.cryptoBody}</p>
            <div className="crypto-nets">
              <button
                className={net === 'bep20' ? 'active' : ''}
                onClick={() => {
                  setNet('bep20')
                  setChosen('')
                }}
              >
                {copy.bep20}
              </button>
              <button
                className={net === 'trc20' ? 'active' : ''}
                onClick={() => {
                  setNet('trc20')
                  setChosen('')
                }}
              >
                {copy.trc20}
              </button>
            </div>
          </>
        )}
        <button
          className="btn btn-primary"
          onClick={() =>
            setChosen(tab === 'card' ? copy.chosenCard : copy.chosenCrypto(net === 'bep20' ? copy.bep20 : copy.trc20))
          }
        >
          {copy.confirmDemo}
        </button>
        {chosen && (
          <div className="alert chosen-note">
            <strong>{copy.chosenMethod}:</strong> {chosen}
            <div>{copy.demoOnly}</div>
          </div>
        )}
        <button className="btn btn-ghost" style={{ marginTop: 12 }} onClick={onClose}>
          {copy.close}
        </button>
      </div>
    </div>
  )
}

function Legal({ lang, kind, onBack }: { lang: Lang; kind: 'privacy' | 'terms'; onBack: () => void }) {
  const copy = t(lang)
  const title = kind === 'privacy' ? copy.privacyTitle : copy.termsTitle
  const body = kind === 'privacy' ? copy.privacyBody : copy.termsBody
  return (
    <div className="container">
      <article className="card legal-card">
        <button className="btn btn-ghost" onClick={onBack}>
          {copy.backHome}
        </button>
        <h1>{title}</h1>
        {body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </article>
    </div>
  )
}
