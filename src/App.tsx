import { useEffect, useMemo, useRef, useState } from 'react'
import { AuthModal } from './AuthModal'
import { MODELS, PLANS, formatPrice, planPrice, t } from './i18n'
import { costForMode, discountedCredits, requestGeneration, resumeGeneration, VIDEO_TIMEOUT_MS, type QueuedVideoJob } from './lib/generate'
import { fetchProfile, spendProfileCredits } from './lib/profile'
import { ensureSession, isSignInError, supabase } from './lib/supabase'
import { downloadResult, samplePhotoUrl, toModelImageUrl } from './media'
import { buildShortScript, enhancePrompt, promptLanguage } from './prompt'
import { clearActiveJob, readActiveJob, readGallery, readHashView, readLang, writeActiveJob, writeGallery, writeHash, writeLang } from './storage'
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

function modelsFor(mode: StudioMode) {
  return MODELS.filter((model) => model.modes.includes(mode))
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M9 3h6l1 2h4v2H4V5h4l1-2zm1 6h2v9h-2V9zm4 0h2v9h-2V9zM7 9h2v9H7V9zm-1 12h12a1 1 0 0 0 1-1V8H5v12a1 1 0 0 0 1 1z"
      />
    </svg>
  )
}

function newSeed() {
  return Math.floor(Math.random() * 1_000_000_000)
}

function templatePrompt(id: 'ugc' | 'reels' | 'trailer' | 'animate', lang: Lang) {
  if (lang === 'ru') {
    if (id === 'ugc') {
      return 'UGC-обзор товара: человек в кадре держит продукт у окна, естественный дневной свет, честная реакция, крупные планы фактуры и короткий призыв попробовать.'
    }
    if (id === 'reels') {
      return 'Вертикальная реклама для Reels / Shorts: хук в первую секунду, динамичный монтажный ритм, продукт в центре, яркий контровой свет и финальный кадр с оффером.'
    }
    if (id === 'trailer') {
      return 'Кинематографичный трейлер: широкий план, медленный наезд 35 мм, дымка, объёмный свет, драматичная пауза и финальный титр.'
    }
    return 'Оживи фото: сохрани лицо и композицию исходного кадра, добавь лёгкое движение камеры, естественное моргание и мягкий свет.'
  }
  if (id === 'ugc') {
    return 'UGC product review: a person holds the product by a window, natural daylight, honest reaction, close texture shots, and a short call to try it.'
  }
  if (id === 'reels') {
    return 'Vertical Reels / Shorts ad: a hook in the first second, punchy pacing, product in the center, bright rim light, and a final offer frame.'
  }
  if (id === 'trailer') {
    return 'Cinematic trailer: wide establishing shot, slow 35mm push-in, haze, volumetric light, a dramatic pause, and a final title card.'
  }
  return 'Animate this photo: keep the face and composition, add a gentle camera move, natural blinking, and soft light.'
}

function sceneStep(progress: number) {
  if (progress < 34) return 0
  if (progress < 67) return 1
  return 2
}

function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function defaultDuration(model: ModelId): Duration {
  if (model === 'hailuo') return '6s'
  return '5s'
}

function smartPresetPrompt(id: 'hug' | 'smile' | 'product' | 'nature', lang: Lang) {
  if (lang === 'ru') {
    if (id === 'hug') {
      return 'Тёплое семейное объятие: люди мягко обнимаются, сохраняя исходные лица и черты, естественные улыбки, спокойный свет, без смены внешности, затем кадр мягко возвращается к близким.'
    }
    if (id === 'smile') {
      return 'Человек слегка поворачивается к камере и мягко улыбается, лицо и идентичность остаются как на исходном фото, естественное моргание, без искажения черт.'
    }
    if (id === 'product') {
      return 'Медленный рекламный облёт товара: камера плавно обходит продукт, товар остаётся чётким и узнаваемым, студийный свет, без искажения формы.'
    }
    return 'Лёгкий живой ветер шевелит волосы и ткань, природа на фоне мягко движется, лицо человека сохраняется без изменений.'
  }
  if (id === 'hug') {
    return 'Warm family hug: people gently embrace while keeping the original faces and features, natural smiles, calm light, no change of appearance, then the frame softly returns to the loved ones.'
  }
  if (id === 'smile') {
    return 'The person gently turns toward the camera and smiles, the face and identity stay as in the source photo, natural blinking, no distorted features.'
  }
  if (id === 'product') {
    return 'Slow product ad orbit: the camera smoothly circles the product, the item stays sharp and recognizable, studio light, no warped shape.'
  }
  return 'A light living wind moves hair and fabric, nature in the background moves softly, the person\'s face stays unchanged.'
}

function needsPhoto(mode: StudioMode) {
  return mode === 'i2v' || mode === 'restore' || mode === 'lipsync'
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
  const [authHint, setAuthHint] = useState('')
  const [profileError, setProfileError] = useState('')
  const copy = t(lang)

  const openAuth = (mode: 'signin' | 'signup' = 'signin', hint = '') => {
    setAuthMode(mode)
    setAuthHint(hint)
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

    void supabase.auth
      .getSession()
      .then(async ({ data }) => {
        let session = data.session
        if (session?.access_token && (session.expires_at ?? 0) * 1000 <= Date.now() + 30_000) {
          session = (await ensureSession()) ?? session
        }
        const user = session?.user
        void applySession(user?.id ?? null, user?.email ?? '')
      })
      .catch(() => {
        void applySession(null, '')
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
            {!userId && (
              <button className="btn btn-primary start-free" onClick={() => openStudio()}>
                {copy.startFree}
              </button>
            )}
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
            {!userId && (
              <button className="btn btn-primary" onClick={() => openStudio()}>
                {copy.startFree}
              </button>
            )}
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
            onRequireAuth={() => openAuth('signup', copy.authGenerateHint)}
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
          hint={authHint}
          onClose={() => {
            setAuthOpen(false)
            setAuthHint('')
          }}
          onAuthed={() => {
            setAuthOpen(false)
            setAuthHint('')
          }}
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
  const [model, setModel] = useState<ModelId>(available[0]?.id ?? 'hailuo')
  const [aspect, setAspect] = useState<Aspect>('9:16')
  const [duration, setDuration] = useState<Duration>('6s')
  const [photoUrl, setPhotoUrl] = useState<string>()
  const [photoName, setPhotoName] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [renderingVideo, setRenderingVideo] = useState(false)
  const [progress, setProgress] = useState(0)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [renderStartedAt, setRenderStartedAt] = useState<number | null>(null)
  const [error, setError] = useState<'prompt' | 'photo' | 'credits' | 'enhance' | 'spend' | 'generate' | ''>('')
  const [spendError, setSpendError] = useState('')
  const [generateError, setGenerateError] = useState('')
  const [enhanceNote, setEnhanceNote] = useState('')
  const [gallery, setGallery] = useState<GalleryItem[]>(() => readGallery())
  const [activeId, setActiveId] = useState<string | null>(gallery[0]?.id ?? null)
  const [seedLock, setSeedLock] = useState(false)
  const [lockedSeed, setLockedSeed] = useState<number | null>(null)
  const [faceRestore, setFaceRestore] = useState(false)
  const [faceLock, setFaceLock] = useState(true)
  const [endFrameLock, setEndFrameLock] = useState(false)
  const [colorize, setColorize] = useState(false)
  const [occasion, setOccasion] = useState('')
  const [recipientName, setRecipientName] = useState('')
  const timer = useRef<number | null>(null)
  const resumeStarted = useRef(false)
  const generateCost = costForMode(mode, model, duration)
  const showDuration = (mode === 'i2v' || mode === 't2v' || mode === 'short') && model === 'hailuo'

  useEffect(() => {
    if (available.length > 0 && !available.some((item) => item.id === model)) {
      setModel(available[0].id)
    }
  }, [available, model])

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current)
    }
  }, [])

  useEffect(() => {
    if (!renderingVideo || !renderStartedAt) return
    const tick = () => {
      const elapsed = Date.now() - renderStartedAt
      setElapsedMs(elapsed)
      setProgress(Math.min(95, Math.max(8, Math.round((elapsed / VIDEO_TIMEOUT_MS) * 100))))
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [renderingVideo, renderStartedAt])

  useEffect(() => {
    if (photoName === 'sample') setPhotoUrl(samplePhotoUrl(lang))
    setEnhanceNote('')
  }, [lang, photoName])

  const active = gallery.find((item) => item.id === activeId) ?? gallery[0]
  const scenes = [copy.scene1, copy.scene2, copy.scene3]
  const currentScene = sceneStep(progress)

  const changeMode = (next: StudioMode) => {
    setMode(next)
    const nextModel = modelsFor(next)[0]?.id ?? model
    setModel(nextModel)
    setDuration(defaultDuration(nextModel))
    if (next === 'short' || next === 'storyboard') setAspect('9:16')
    setError('')
    setGenerateError('')
  }

  const currentSeed = () => {
    if (!seedLock) return null
    if (lockedSeed != null) return lockedSeed
    const seed = newSeed()
    setLockedSeed(seed)
    return seed
  }

  const applyTemplate = (id: 'ugc' | 'reels' | 'trailer' | 'animate') => {
    setPrompt(templatePrompt(id, lang))
    if (id === 'animate') changeMode('i2v')
    if (id === 'reels') changeMode('storyboard')
    if (id === 'trailer') changeMode('t2v')
    if (id === 'ugc') changeMode('t2v')
    setError('')
  }

  const onFile = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      void toModelImageUrl(String(reader.result))
        .then((prepared) => {
          setPhotoUrl(prepared)
          setPhotoName(file.name)
          setError('')
        })
        .catch(() => {
          setPhotoUrl(String(reader.result))
          setPhotoName(file.name)
          setError('')
        })
    }
    reader.readAsDataURL(file)
  }

  const enhance = () => {
    if (!prompt.trim()) {
      setError('enhance')
      setEnhanceNote('')
      return
    }
    setPrompt(enhancePrompt(prompt, promptLanguage(prompt, lang), mode))
    setError('')
    setEnhanceNote(copy.enhancedNote)
  }

  const chargeAfterResult = async (cost: number, currentCredits: number) => {
    if (!userId) return
    try {
      const profile = await spendProfileCredits(userId, cost, currentCredits)
      setCredits(profile.credits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      setError('spend')
      setSpendError(message)
    }
  }

  const persistQueuedJob = (job: QueuedVideoJob) => {
    writeActiveJob(job)
    setRenderingVideo(true)
    setRenderStartedAt(job.startedAt)
  }

  const showVideoResult = (
    resultUrl: string,
    nextPrompt: string,
    selectedModel: ModelId,
    sourceUrl?: string,
    cost?: number,
    audioUrl?: string,
    nextMode?: StudioMode,
  ) => {
    const item: GalleryItem = {
      id: `${Date.now()}`,
      createdAt: Date.now(),
      mode: nextMode ?? mode,
      model: selectedModel,
      prompt: nextPrompt,
      aspect,
      duration,
      previewUrl: sourceUrl || resultUrl,
      resultUrl,
      resultKind: 'video',
      sourceName: photoName,
      sourceUrl,
      cost,
      seed: lockedSeed,
      audioUrl,
    }
    const nextGallery = [item, ...gallery].slice(0, 12)
    setGallery(nextGallery)
    writeGallery(nextGallery)
    setActiveId(item.id)
    setProgress(100)
    return item
  }

  const runGenerate = async (
    kind: 'image' | 'video' | 'voice' | 'storyboard' | 'animate' | 'restore' | 'lipsync' | 'song',
    extra?: { imageUrl?: string; prompt?: string; discount?: boolean; mode?: StudioMode; model?: ModelId; duration?: Duration },
  ) => {
    const nextMode = extra?.mode ?? mode
    const nextPrompt = (
      extra?.prompt ??
      (nextMode === 'song' ? `${occasion.trim()} ${recipientName.trim()}`.trim() : prompt)
    ).trim()
    const nextDuration = extra?.duration ?? duration
    const selectedModel =
      extra?.model ||
      (kind === 'animate' && model !== 'live-portrait' && model !== 'hailuo' && model !== 'kling-pro' ? 'hailuo' : model)
    if (nextMode === 'song') {
      if (!(occasion.trim() && recipientName.trim()) && !extra?.prompt?.trim()) {
        setError('prompt')
        return null
      }
    } else if (nextMode === 'lipsync') {
      if (!nextPrompt || nextPrompt.length > 200) {
        setError('prompt')
        return null
      }
    } else if (nextMode !== 'restore' && !nextPrompt) {
      setError('prompt')
      return null
    }
    if ((needsPhoto(nextMode) || kind === 'animate') && !(extra?.imageUrl || photoUrl)) {
      setError('photo')
      return null
    }
    const session = await ensureSession()
    if (!userId || !session?.access_token) {
      onRequireAuth()
      return null
    }

    const cost = costForMode(kind === 'animate' ? 'i2v' : nextMode, selectedModel, nextDuration, Boolean(extra?.discount))
    let currentCredits = credits
    try {
      const profile = await fetchProfile(userId)
      currentCredits = profile.credits
      setCredits(profile.credits)
      if (profile.credits < cost) {
        setError('credits')
        return null
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      setError('generate')
      setGenerateError(message)
      return null
    }

    const rawImage = extra?.imageUrl || (needsPhoto(nextMode) || kind === 'animate' ? photoUrl : undefined)
    const imageUrl = rawImage ? await toModelImageUrl(rawImage) : undefined
    const result = await requestGeneration(
      {
        kind,
        model: selectedModel,
        prompt: nextPrompt,
        aspect: needsPhoto(nextMode) || kind === 'animate' ? 'auto' : aspect,
        duration: nextDuration,
        lang,
        seed: currentSeed(),
        imageUrl,
        faceRestore: (nextMode === 'i2v' || kind === 'animate') && faceRestore,
        faceLock,
        endFrameLock: (nextMode === 'i2v' || kind === 'animate') && endFrameLock,
        colorize: nextMode === 'restore' && colorize,
        occasion: nextMode === 'song' ? occasion.trim() || extra?.prompt?.trim() : undefined,
        recipientName: nextMode === 'song' ? recipientName.trim() : undefined,
        discount: Boolean(extra?.discount),
      },
      persistQueuedJob,
    )
    if (!result.url && !(result.frames && result.frames.length > 0)) {
      throw new Error(result.error || copy.generateFail)
    }
    return { result, currentCredits, selectedModel, imageUrl, cost }
  }

  const generate = async () => {
    setError('')
    setSpendError('')
    setGenerateError('')
    setEnhanceNote('')
    if (busy) return

    const kind =
      mode === 't2i'
        ? 'image'
        : mode === 'voice'
          ? 'voice'
          : mode === 'storyboard'
            ? 'storyboard'
            : mode === 'restore' || mode === 'lipsync' || mode === 'song'
              ? mode
              : 'video'
    setBusy(true)
    setRenderingVideo(false)
    setProgress(8)
    timer.current = window.setInterval(() => {
      setProgress((value) => Math.min(92, value + 3))
    }, 400)

    try {
      const generated = await runGenerate(kind)
      if (!generated) {
        setBusy(false)
        if (timer.current) window.clearInterval(timer.current)
        return
      }
      const { result, currentCredits, imageUrl, cost } = generated
      const frames = result.frames?.map((frame) => ({ url: frame.url, caption: frame.caption }))
      const previewUrl = frames?.[0]?.url || result.url || ''
      const item: GalleryItem = {
        id: `${Date.now()}`,
        createdAt: Date.now(),
        mode,
        model,
        prompt: mode === 'song' ? `${occasion.trim()}, ${recipientName.trim()}!` : prompt.trim(),
        aspect,
        duration,
        previewUrl: imageUrl || previewUrl,
        resultUrl: result.url || previewUrl,
        resultKind: result.resultKind,
        sourceName: photoName,
        sourceUrl: imageUrl,
        cost,
        script: mode === 'short' || mode === 'storyboard' ? buildShortScript(prompt.trim(), lang) : undefined,
        frames,
        seed: result.seed ?? lockedSeed,
        audioUrl: result.audioUrl,
      }
      const nextGallery = [item, ...gallery].slice(0, 12)
      setGallery(nextGallery)
      writeGallery(nextGallery)
      setActiveId(item.id)
      setProgress(100)
      clearActiveJob()
      await chargeAfterResult(result.cost || cost, currentCredits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      if (isSignInError(message)) {
        onRequireAuth()
        return
      }
      setError('generate')
      setGenerateError(message || copy.generateFail)
      if (!message.includes('timed out')) clearActiveJob()
    } finally {
      if (timer.current) window.clearInterval(timer.current)
      setBusy(false)
      setRenderingVideo(false)
      setRenderStartedAt(null)
    }
  }

  const resumeActiveJob = async (job: QueuedVideoJob) => {
    if (!userId || busy) return
    setBusy(true)
    setRenderingVideo(true)
    setRenderStartedAt(job.startedAt)
    setError('')
    setGenerateError('')
    setPrompt(job.prompt)
    try {
      const profile = await fetchProfile(userId)
      setCredits(profile.credits)
      const result = await resumeGeneration(job, persistQueuedJob)
      if (!result.url) throw new Error(result.error || copy.generateFail)
      const payload = job.payload
      const selectedModel = (typeof payload.model === 'string' ? payload.model : model) as ModelId
      const sourceUrl = typeof payload.imageUrl === 'string' ? payload.imageUrl : undefined
      const jobKind = typeof payload.kind === 'string' ? payload.kind : ''
      const resumedMode: StudioMode =
        jobKind === 'restore' || jobKind === 'lipsync' || jobKind === 'song'
          ? jobKind
          : sourceUrl
            ? 'i2v'
            : mode
      setMode(resumedMode)
      showVideoResult(result.url, job.prompt, selectedModel, sourceUrl, result.cost || job.cost, result.audioUrl, resumedMode)
      clearActiveJob()
      await chargeAfterResult(result.cost || job.cost, profile.credits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      if (isSignInError(message)) {
        onRequireAuth()
        return
      }
      setError('generate')
      setGenerateError(message || copy.generateFail)
      if (!message.includes('timed out')) clearActiveJob()
    } finally {
      setBusy(false)
      setRenderingVideo(false)
      setRenderStartedAt(null)
    }
  }

  useEffect(() => {
    if (!authReady || !userId || resumeStarted.current) return
    const job = readActiveJob()
    if (!job) return
    resumeStarted.current = true
    void resumeActiveJob(job)
  }, [authReady, userId])

  const redoWithDiscount = async () => {
    if (!active || active.resultKind !== 'video' || busy) return
    const source = active.sourceUrl || photoUrl
    if (needsPhoto(active.mode) && !source) {
      setError('photo')
      return
    }
    setBusy(true)
    setRenderingVideo(false)
    setError('')
    setGenerateError('')
    setProgress(8)
    try {
      setPrompt(active.prompt)
      setMode(active.mode)
      setModel(active.model)
      setDuration(active.duration)
      if (source) {
        setPhotoUrl(source)
        setPhotoName(active.sourceName || photoName)
      }
      const generated = await runGenerate(active.mode === 'restore' || active.mode === 'lipsync' || active.mode === 'song' ? active.mode : 'video', {
        prompt: active.prompt,
        imageUrl: needsPhoto(active.mode) ? source : undefined,
        discount: true,
        mode: active.mode,
        model: active.model,
        duration: active.duration,
      })
      if (!generated?.result.url) return
      showVideoResult(
        generated.result.url,
        active.prompt,
        generated.selectedModel,
        generated.imageUrl,
        generated.cost,
        generated.result.audioUrl,
      )
      clearActiveJob()
      await chargeAfterResult(generated.result.cost || generated.cost, generated.currentCredits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      if (isSignInError(message)) {
        onRequireAuth()
        return
      }
      setError('generate')
      setGenerateError(message || copy.generateFail)
      if (!message.includes('timed out')) clearActiveJob()
    } finally {
      setBusy(false)
      setRenderingVideo(false)
      setRenderStartedAt(null)
    }
  }

  const regenerateFrame = async (index: number) => {
    if (!active?.frames || busy) return
    setBusy(true)
    setError('')
    try {
      const generated = await runGenerate('image', { prompt: active.frames[index].caption })
      if (!generated?.result.url) return
      const frames = active.frames.map((frame, frameIndex) => (frameIndex === index ? { ...frame, url: generated.result.url! } : frame))
      const nextItem = { ...active, frames, previewUrl: frames[0].url, resultUrl: frames[0].url }
      const nextGallery = gallery.map((item) => (item.id === active.id ? nextItem : item))
      setGallery(nextGallery)
      writeGallery(nextGallery)
      await chargeAfterResult(generated.result.cost || generated.cost, generated.currentCredits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      if (isSignInError(message)) {
        onRequireAuth()
        return
      }
      setError('generate')
      setGenerateError(message)
    } finally {
      setBusy(false)
    }
  }

  const animateFrame = async (frameUrl: string, caption: string) => {
    if (busy) return
    setBusy(true)
    setRenderingVideo(false)
    setError('')
    try {
      const generated = await runGenerate('animate', { imageUrl: frameUrl, prompt: caption || prompt })
      if (!generated?.result.url) return
      const item: GalleryItem = {
        id: `${Date.now()}`,
        createdAt: Date.now(),
        mode: 'i2v',
        model,
        prompt: caption || prompt.trim(),
        aspect,
        duration,
        previewUrl: frameUrl,
        resultUrl: generated.result.url,
        resultKind: 'video',
        sourceUrl: frameUrl,
        cost: generated.cost,
        seed: lockedSeed,
      }
      const nextGallery = [item, ...gallery].slice(0, 12)
      setGallery(nextGallery)
      writeGallery(nextGallery)
      setActiveId(item.id)
      clearActiveJob()
      await chargeAfterResult(generated.result.cost || generated.cost, generated.currentCredits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      if (isSignInError(message)) {
        onRequireAuth()
        return
      }
      setError('generate')
      setGenerateError(message)
    } finally {
      setBusy(false)
      setRenderingVideo(false)
    }
  }

  const persistGallery = (nextGallery: GalleryItem[]) => {
    setGallery(nextGallery)
    writeGallery(nextGallery)
    setActiveId((current) => {
      if (current && nextGallery.some((item) => item.id === current)) return current
      return nextGallery[0]?.id ?? null
    })
  }

  const deleteItem = (id: string) => {
    persistGallery(gallery.filter((item) => item.id !== id))
  }

  const clearGallery = () => {
    if (!window.confirm(copy.clearAllConfirm)) return
    persistGallery([])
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
            <option value="storyboard">{copy.modeStoryboard}</option>
            <option value="t2v">{copy.modeT2v}</option>
            <option value="i2v">{copy.modeI2v}</option>
            <option value="t2i">{copy.modeT2i}</option>
            <option value="voice">{copy.modeVoice}</option>
            <option value="restore">{copy.modeRestore}</option>
            <option value="lipsync">{copy.modeLipsync}</option>
            <option value="song">{copy.modeSong}</option>
          </select>
        </div>
        {mode === 'storyboard' && <p className="muted">{copy.storyboardHint}</p>}
        {mode === 'restore' && <p className="muted">{copy.restoreHint}</p>}
        {mode === 'lipsync' && <p className="muted">{copy.lipsyncHint}</p>}
        {mode === 'song' && <p className="muted">{copy.songHint}</p>}
        <label className="seed-lock">
          <input
            type="checkbox"
            checked={seedLock}
            onChange={(event) => {
              const enabled = event.target.checked
              setSeedLock(enabled)
              setLockedSeed(enabled ? lockedSeed ?? newSeed() : null)
            }}
          />
          <span>
            <strong>{copy.seedLock}</strong>
            <small>{copy.seedLockHint}</small>
          </span>
        </label>
        {available.length > 0 && (
          <div className="field">
            <label htmlFor="model">{copy.modelLabel}</label>
            <select
              id="model"
              value={model}
              onChange={(event) => {
                const nextModel = event.target.value as ModelId
                setModel(nextModel)
                setDuration(defaultDuration(nextModel))
              }}
            >
              {available.map((item) => (
                <option key={item.id} value={item.id}>
                  {copy[item.nameKey]}
                </option>
              ))}
            </select>
          </div>
        )}
        {mode === 'i2v' && model === 'hailuo' && <p className="model-hint">{copy.hailuoHint}</p>}
        {mode === 'i2v' && model === 'kling-pro' && <p className="model-hint">{copy.klingHint}</p>}
        {mode === 'i2v' && model === 'live-portrait' && <div className="model-badge">{copy.livePortraitBadge}</div>}
        {mode !== 'voice' && !needsPhoto(mode) && mode !== 'song' && (
          <div className="field">
            <label htmlFor="aspect">{copy.aspectLabel}</label>
            <select id="aspect" value={aspect} onChange={(event) => setAspect(event.target.value as Aspect)}>
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>
          </div>
        )}
        {mode === 'i2v' && <p className="muted">{copy.aspectOriginal}</p>}
        {(mode === 'i2v' || mode === 't2v' || mode === 'short') && (
          <label className="seed-lock">
            <input type="checkbox" checked={faceLock} onChange={(event) => setFaceLock(event.target.checked)} />
            <span>
              <strong>{copy.faceLock}</strong>
              <small>{copy.faceLockHint}</small>
            </span>
          </label>
        )}
        {mode === 'i2v' && (
          <label className="seed-lock">
            <input type="checkbox" checked={endFrameLock} onChange={(event) => setEndFrameLock(event.target.checked)} />
            <span>
              <strong>{copy.endFrameLock}</strong>
              <small>{copy.endFrameLockHint}</small>
            </span>
          </label>
        )}
        {mode === 'i2v' && (
          <label className="seed-lock">
            <input type="checkbox" checked={faceRestore} onChange={(event) => setFaceRestore(event.target.checked)} />
            <span>
              <strong>{copy.faceRestore}</strong>
              <small>{copy.faceRestoreHint}</small>
            </span>
          </label>
        )}
        {mode === 'restore' && (
          <label className="seed-lock">
            <input type="checkbox" checked={colorize} onChange={(event) => setColorize(event.target.checked)} />
            <span>
              <strong>{copy.colorizePhoto}</strong>
              <small>{copy.colorizePhotoHint}</small>
            </span>
          </label>
        )}
        {showDuration && (
          <div className="field">
            <label htmlFor="duration">{copy.durationLabel}</label>
            <select id="duration" value={duration === '10s' ? '10s' : '6s'} onChange={(event) => setDuration(event.target.value as Duration)}>
              <option value="6s">{copy.duration6}</option>
              <option value="10s">{copy.duration10}</option>
            </select>
          </div>
        )}
        {needsPhoto(mode) && (
          <div className="field">
            <label>{mode === 'i2v' ? copy.modeI2v : mode === 'restore' ? copy.modeRestore : copy.modeLipsync}</label>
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
                <img className="photo-preview object-contain max-h-80 w-full bg-black/40" src={photoUrl} alt={photoName || copy.sampleReady} />
                <p className="muted">{photoName === 'sample' ? copy.sampleReady : copy.photoReady}</p>
              </>
            )}
          </div>
        )}
        {mode === 'i2v' && (
          <div className="template-row" aria-label={copy.smartPresetsLabel}>
            <span>{copy.smartPresetsLabel}</span>
            <button className="btn btn-ghost" type="button" onClick={() => setPrompt(smartPresetPrompt('hug', lang))}>
              {copy.presetHug}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setPrompt(smartPresetPrompt('smile', lang))}>
              {copy.presetSmile}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setPrompt(smartPresetPrompt('product', lang))}>
              {copy.presetProduct}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setPrompt(smartPresetPrompt('nature', lang))}>
              {copy.presetNature}
            </button>
          </div>
        )}
        {mode === 'song' && (
          <>
            <div className="field">
              <label htmlFor="occasion">{copy.occasionLabel}</label>
              <input
                id="occasion"
                value={occasion}
                onChange={(event) => setOccasion(event.target.value)}
                placeholder={copy.occasionPlaceholder}
              />
            </div>
            <div className="field">
              <label htmlFor="recipient">{copy.recipientLabel}</label>
              <input
                id="recipient"
                value={recipientName}
                onChange={(event) => setRecipientName(event.target.value)}
                placeholder={copy.recipientPlaceholder}
              />
            </div>
          </>
        )}
        {mode !== 'restore' && mode !== 'lipsync' && mode !== 'song' && (
          <div className="template-row" aria-label={copy.templatesLabel}>
            <span>{copy.templatesLabel}</span>
            <button className="btn btn-ghost" type="button" onClick={() => applyTemplate('ugc')}>
              {copy.templateUgc}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => applyTemplate('reels')}>
              {copy.templateReels}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => applyTemplate('trailer')}>
              {copy.templateTrailer}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => applyTemplate('animate')}>
              {copy.templateAnimate}
            </button>
          </div>
        )}
        {mode !== 'song' && (
          <div className="field">
            <label htmlFor="prompt">{mode === 'lipsync' ? copy.speechLabel : copy.promptLabel}</label>
            <textarea
              id="prompt"
              value={prompt}
              maxLength={mode === 'lipsync' ? 200 : undefined}
              onChange={(event) => {
                setPrompt(mode === 'lipsync' ? event.target.value.slice(0, 200) : event.target.value)
                setEnhanceNote('')
              }}
              placeholder={mode === 'lipsync' ? copy.speechPlaceholder : copy.promptPlaceholder}
            />
            {mode === 'lipsync' && <p className="muted">{prompt.length}/200</p>}
          </div>
        )}
        {mode !== 'lipsync' && mode !== 'song' && (
          <button className="btn btn-magic" type="button" disabled={busy} onClick={enhance} style={{ marginBottom: 12 }}>
            {copy.enhancePrompt}
          </button>
        )}
        {enhanceNote && <p className="enhance-note">{enhanceNote}</p>}
        {error === 'enhance' && <div className="alert">{copy.enhanceNeed}</div>}
        {error === 'prompt' && (
          <div className="alert">{mode === 'lipsync' ? copy.needSpeech : mode === 'song' ? copy.needOccasion : copy.needPrompt}</div>
        )}
        {error === 'photo' && <div className="alert">{copy.needPhoto}</div>}
        {profileError && <div className="alert">{profileError}</div>}
        {error === 'spend' && <div className="alert">{spendError || copy.authSpendError}</div>}
        {error === 'generate' && (
          <div className="alert alert-error" role="alert">
            {generateError || copy.generateFail}
          </div>
        )}
        {(error === 'credits' || (Boolean(userId) && credits < generateCost && !error)) && (
          <div className="alert">{copy.insufficient(generateCost)}</div>
        )}
        <button
          className="btn btn-primary"
          disabled={busy || !authReady || (Boolean(userId) && credits < generateCost)}
          onClick={() => void generate()}
        >
          {busy ? (renderingVideo ? copy.renderingVideo : copy.generating) : copy.generate(generateCost)}
        </button>
      </section>

      <section className="card workspace">
        <h2>{copy.workspaceTitle}</h2>
        {busy && (
          <>
            <p className="muted">
              {renderingVideo ? copy.renderingVideo : mode === 'short' ? copy.sceneProgress : copy.progressLabel}: {progress}%
            </p>
            {renderingVideo && (
              <p className="render-timer">{copy.renderTimer(formatClock(elapsedMs), formatClock(VIDEO_TIMEOUT_MS))}</p>
            )}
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
            {active.frames && active.frames.length > 0 ? (
              <div className="storyboard-grid">
                {active.frames.map((frame, index) => (
                  <article className="storyboard-card" key={`${frame.url}-${index}`}>
                    <img src={frame.url} alt={frame.caption} />
                    <p>{frame.caption}</p>
                    <div className="gallery-actions">
                      <button className="btn btn-ghost" onClick={() => void regenerateFrame(index)}>
                        {copy.regenerateFrame}
                      </button>
                      <button className="btn btn-primary" onClick={() => void animateFrame(frame.url, frame.caption)}>
                        {copy.animateFrame}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="result-frame">
                {active.resultKind === 'video' ? (
                  <>
                    <video className="object-contain max-h-80 w-full bg-black/40" src={active.resultUrl} controls playsInline />
                    {active.audioUrl && <audio src={active.audioUrl} controls />}
                  </>
                ) : active.resultKind === 'audio' ? (
                  <audio src={active.resultUrl || active.previewUrl} controls />
                ) : (
                  <img className="object-contain max-h-80 w-full bg-black/40" src={active.resultUrl || active.previewUrl} alt={active.prompt} />
                )}
              </div>
            )}
            <p>
              <strong>{copy.resultReady}</strong> · {active.prompt}
            </p>
            {active.script && (
              <>
                <h3>{copy.scriptTitle}</h3>
                <p className="script-block">{active.script}</p>
              </>
            )}
            <div className="gallery-actions">
              <button className="btn btn-primary" onClick={() => void downloadResult(active).catch((caught) => {
                const message = caught instanceof Error ? caught.message : String(caught)
                setError('generate')
                setGenerateError(message)
              })}>
                {active.resultKind === 'audio' ? copy.downloadAudio : active.resultKind === 'video' ? copy.downloadMp4 : copy.downloadPng}
              </button>
              <button className="btn btn-ghost" onClick={() => repeat(active)}>
                {copy.repeat}
              </button>
              {active.resultKind === 'video' && (
                <button className="btn btn-ghost" type="button" onClick={() => void redoWithDiscount()}>
                  {copy.redoDiscount(discountedCredits(active.cost || costForMode(active.mode, active.model, active.duration)))}
                </button>
              )}
              <button className="btn btn-danger" type="button" onClick={() => deleteItem(active.id)}>
                <TrashIcon />
                {copy.deleteItem}
              </button>
            </div>
          </>
        )}

        <div className="gallery-head">
          <h3>{copy.galleryTitle}</h3>
          {gallery.length > 0 && (
            <button className="btn btn-danger" type="button" onClick={clearGallery}>
              {copy.clearAll}
            </button>
          )}
        </div>
        {gallery.length === 0 && <p className="muted">{copy.galleryEmpty}</p>}
        <div className="gallery">
          {gallery.map((item) => (
            <article className="card gallery-item" key={item.id}>
              <button className="text-link" onClick={() => setActiveId(item.id)} style={{ padding: 0, width: '100%' }}>
                {item.resultKind === 'video' ? (
                  <video className="object-contain max-h-80 w-full bg-black/40" src={item.resultUrl} muted playsInline />
                ) : item.resultKind === 'audio' ? (
                  <div className="audio-thumb">{copy.modeVoice}</div>
                ) : (
                  <img src={item.previewUrl} alt={item.prompt} />
                )}
              </button>
              <p className="muted">{item.prompt}</p>
              <div className="gallery-actions">
                <button className="btn btn-ghost" onClick={() => void downloadResult(item).catch((caught) => {
                  const message = caught instanceof Error ? caught.message : String(caught)
                  setError('generate')
                  setGenerateError(message)
                })}>
                  {item.resultKind === 'audio' ? copy.downloadAudio : item.resultKind === 'video' ? copy.downloadMp4 : copy.downloadPng}
                </button>
                <button className="btn btn-ghost" onClick={() => repeat(item)}>
                  {copy.repeat}
                </button>
                <button className="btn btn-danger" type="button" onClick={() => deleteItem(item.id)} aria-label={copy.deleteItem}>
                  <TrashIcon />
                  {copy.deleteItem}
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
