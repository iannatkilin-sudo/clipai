import { useEffect, useRef, useState } from 'react'
import { AuthModal } from './AuthModal'
import { captionLiftFor, resolveAspect } from './aspect'
import { exportClip1080 } from './exportClip'
import {
  ASPECT_CHOICES,
  CAPTION_STYLES,
  CLIP_LENGTHS,
  FILL_MODES,
  PLANS,
  SPEECH_LANGS,
  STUDIO_ASPECTS,
  aspectChoiceLabel,
  captionStyleLabel,
  clipLengthLabel,
  fillModeLabel,
  formatPrice,
  formatRub,
  planMinutes,
  planPrice,
  speechLangLabel,
  t,
} from './i18n'
import { addProfileMinutes, fetchProfile, spendProfileCredits } from './lib/profile'
import { ensureSession, supabase } from './lib/supabase'
import { buildClips, formatTimecode, minutesForDuration, parseSourceUrl, rebuildCaptionWords } from './repurpose'
import { readHashView, readLang, writeHash, writeLang } from './storage'
import type {
  BillPeriod,
  Billing,
  AspectChoice,
  AspectRatio,
  CaptionStyle,
  ClipLength,
  CryptoNet,
  FillMode,
  Lang,
  PayTab,
  PlanId,
  ProcessStep,
  RepurposeJob,
  SpeechLang,
  View,
  ViralClip,
} from './types'

const STEPS: ProcessStep[] = ['transcribe', 'moments', 'focus', 'captions']

function readVideoMeta(url: string) {
  return new Promise<{ duration: number; width: number; height: number }>((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.src = url
    video.onloadedmetadata = () =>
      resolve({
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
      })
    video.onerror = () => reject(new Error('video'))
  })
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => readLang())
  const [minutes, setMinutes] = useState(0)
  const [view, setView] = useState<View>(() => readHashView().view)
  const [menuOpen, setMenuOpen] = useState(false)
  const [billing, setBilling] = useState<Billing>('subscription')
  const [period, setPeriod] = useState<BillPeriod>('yearly')
  const [payPlan, setPayPlan] = useState<PlanId | null>(null)
  const [job, setJob] = useState<RepurposeJob | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState('')
  const [authReady, setAuthReady] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [authHint, setAuthHint] = useState('')
  const [profileError, setProfileError] = useState('')
  const [payNotice, setPayNotice] = useState('')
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
        setMinutes(0)
        setProfileError('')
        setAuthReady(true)
        return
      }
      setProfileError('')
      try {
        const profile = await fetchProfile(nextUserId, email)
        if (!active) return
        setMinutes(profile.credits)
        if (profile.email) setUserEmail(profile.email)
      } catch (caught) {
        if (!active) return
        const message = caught instanceof Error ? caught.message : String(caught)
        console.error(message)
        setMinutes(0)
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
    const nextCopy = t(lang)
    document.documentElement.lang = lang
    document.title = nextCopy.pageTitle
    const description = document.querySelector('meta[name="description"]')
    if (description) description.setAttribute('content', nextCopy.pageDescription)
    writeLang(lang)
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

  const startJob = (nextJob: RepurposeJob) => {
    setJob(nextJob)
    go('studio')
  }

  return (
    <div className="app-shell">
      <header className="header">
        <div className="container header-inner">
          <button className="logo text-link" onClick={() => go('landing')} aria-label={copy.brand}>
            <span className="logo-mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <rect x="2" y="3" width="12" height="10" rx="2" fill="#3B82F6" />
                <path d="M6.4 5.4v5.2L11 8 6.4 5.4z" fill="#F8FAFC" />
              </svg>
            </span>
            {copy.brand}
          </button>
          <nav className="nav" aria-label={copy.navLabel}>
            <button onClick={() => go('landing', 'features')}>{copy.navFeatures}</button>
            <button onClick={() => go('landing', 'how')}>{copy.navHow}</button>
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
            {(userId || minutes > 0) && <span className="minutes-badge">{copy.minutesBadge(minutes)}</span>}
            {userId ? (
              <>
                <span className="user-email" title={userEmail}>
                  {userEmail}
                </span>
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
              <button className="btn btn-primary start-free" onClick={() => openAuth('signup')}>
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
            billing={billing}
            setBilling={setBilling}
            period={period}
            setPeriod={setPeriod}
            onStart={startJob}
            onPay={setPayPlan}
            onFree={() => openAuth('signup')}
          />
        )}
        {view === 'studio' && (
          <Studio
            lang={lang}
            job={job}
            setJob={setJob}
            minutes={minutes}
            setMinutes={setMinutes}
            userId={userId}
            authReady={authReady}
            onRequireAuth={() => openAuth('signup', copy.authGenerateHint)}
          />
        )}
        {(view === 'privacy' || view === 'terms' || view === 'refund') && (
          <Legal lang={lang} kind={view} onBack={() => go('landing')} />
        )}
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <div className="logo">{copy.brand}</div>
            <p className="muted">{copy.footerTag}</p>
          </div>
          <div className="footer-links">
            <button onClick={() => go('landing', 'features')}>{copy.navFeatures}</button>
            <button onClick={() => go('landing', 'pricing')}>{copy.navPricing}</button>
            <button onClick={() => go('studio')}>{copy.navStudio}</button>
          </div>
          <div className="footer-links">
            <button onClick={() => go('terms')}>{copy.terms}</button>
            <button onClick={() => go('privacy')}>{copy.privacy}</button>
            <button onClick={() => go('refund')}>{copy.refund}</button>
            <span className="muted">
              {copy.support}: {copy.supportEmail}
            </span>
            <span className="muted">{copy.supportHours}</span>
          </div>
        </div>
      </footer>

      {payPlan && payPlan !== 'free' && (
        <PayModal
          lang={lang}
          planId={payPlan}
          billing={billing}
          period={period}
          userId={userId}
          minutes={minutes}
          onClose={() => setPayPlan(null)}
          onPaid={(nextMinutes) => {
            setMinutes(nextMinutes)
            setPayPlan(null)
            setPayNotice(copy.paySuccess)
            window.setTimeout(() => setPayNotice(''), 4000)
          }}
        />
      )}
      {payNotice && (
        <div className="alert pay-toast" role="status">
          {payNotice}
        </div>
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

function LaunchPanel({
  lang,
  onStart,
}: {
  lang: Lang
  onStart: (job: RepurposeJob) => void
}) {
  const copy = t(lang)
  const [tab, setTab] = useState<'link' | 'upload'>('link')
  const [link, setLink] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [over, setOver] = useState(false)
  const [speechLang, setSpeechLang] = useState<SpeechLang>('ru')
  const [clipLength, setClipLength] = useState<ClipLength>('auto')
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>('hormozi')
  const [aspect, setAspect] = useState<AspectChoice>('9:16')
  const [topic, setTopic] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  const takeFile = (next?: File) => {
    if (!next) return
    setFile(next)
    setTab('upload')
    setError('')
  }

  const submit = () => {
    if (tab === 'upload') {
      if (!file) {
        setError(copy.needSource)
        return
      }
      onStart({
        sourceUrl: URL.createObjectURL(file),
        sourceName: file.name,
        sourceKind: 'file',
        topic: topic.trim() || undefined,
        speechLang,
        clipLength,
        captionStyle,
        aspect,
      })
      return
    }
    const parsed = parseSourceUrl(link)
    if (!parsed) {
      setError(link.trim() ? copy.invalidSource : copy.needSource)
      return
    }
    const sourceName =
      parsed.kind === 'youtube'
        ? 'YouTube'
        : parsed.kind === 'vk'
          ? 'VK Видео'
          : parsed.kind === 'drive'
            ? 'Google Drive'
            : parsed.kind === 'yandex'
              ? 'Яндекс.Диск'
              : parsed.url
    onStart({
      sourceUrl: parsed.url,
      sourceName,
      sourceKind: parsed.kind,
      youtubeId: parsed.kind === 'youtube' ? parsed.youtubeId : undefined,
      vk: parsed.kind === 'vk' ? parsed.vk : undefined,
      topic: topic.trim() || undefined,
      speechLang,
      clipLength,
      captionStyle,
      aspect,
    })
  }

  return (
    <div className="launch-panel">
      <div className="source-tabs" role="tablist" aria-label={copy.sourceTabs}>
        <button className={tab === 'link' ? 'active' : ''} type="button" onClick={() => setTab('link')}>
          {copy.tabLink}
        </button>
        <button className={tab === 'upload' ? 'active' : ''} type="button" onClick={() => setTab('upload')}>
          {copy.tabUpload}
        </button>
      </div>
      {tab === 'link' ? (
        <div className="link-row">
          <input
            value={link}
            onChange={(event) => {
              setLink(event.target.value)
              setError('')
            }}
            placeholder={copy.linkPlaceholder}
            aria-label={copy.tabLink}
          />
        </div>
      ) : (
        <div
          className={`dropzone ${over ? 'over' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault()
            setOver(false)
            takeFile(event.dataTransfer.files[0])
          }}
          onClick={() => inputRef.current?.click()}
        >
          <strong>{copy.dropTitle}</strong>
          <p className="muted">{file ? copy.fileReady(file.name) : copy.dropHint}</p>
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/quicktime,.mp4,.mov,video/*"
            hidden
            onChange={(event) => takeFile(event.target.files?.[0])}
          />
        </div>
      )}
      {tab === 'link' && (
        <div className="platform-row" aria-label={copy.platformsLabel}>
          <span title="YouTube">YouTube</span>
          <span title="VK Видео">VK</span>
          <span title="Google Drive">Drive</span>
          <span title="Яндекс.Диск">{lang === 'ru' ? 'Яндекс' : 'Yandex'}</span>
        </div>
      )}
      <div className="field topic-field">
        <label htmlFor="topic">{copy.topicLabel}</label>
        <input
          id="topic"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          placeholder={copy.topicPlaceholder}
        />
      </div>
      <div className="chip-groups">
        <div className="chip-group">
          <span>{copy.chipAspect}</span>
          <div className="chip-row">
            {ASPECT_CHOICES.map((value) => (
              <button
                key={value}
                className={`chip ${aspect === value ? 'active' : ''}`}
                type="button"
                onClick={() => setAspect(value)}
              >
                {aspectChoiceLabel(value, lang)}
              </button>
            ))}
          </div>
          {aspect === 'auto' && <p className="muted aspect-hint">{copy.aspectAutoHint}</p>}
        </div>
        <div className="chip-group">
          <span>{copy.chipLang}</span>
          <div className="chip-row">
            {SPEECH_LANGS.map((value) => (
              <button
                key={value}
                className={`chip ${speechLang === value ? 'active' : ''}`}
                type="button"
                onClick={() => setSpeechLang(value)}
              >
                {speechLangLabel(value, lang)}
              </button>
            ))}
          </div>
        </div>
        <div className="chip-group">
          <span>{copy.chipLength}</span>
          <div className="chip-row">
            {CLIP_LENGTHS.map((value) => (
              <button
                key={value}
                className={`chip ${clipLength === value ? 'active' : ''}`}
                type="button"
                onClick={() => setClipLength(value)}
              >
                {clipLengthLabel(value, lang)}
              </button>
            ))}
          </div>
        </div>
        <div className="chip-group">
          <span>{copy.chipCaptions}</span>
          <div className="chip-row">
            {CAPTION_STYLES.map((value) => (
              <button
                key={value}
                className={`chip ${captionStyle === value ? 'active' : ''}`}
                type="button"
                onClick={() => setCaptionStyle(value)}
              >
                {captionStyleLabel(value, lang)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {error && <div className="alert">{error}</div>}
      <div className="launch-actions">
        <button className="btn btn-primary" type="button" onClick={submit}>
          {copy.getClips}
        </button>
      </div>
    </div>
  )
}

function Landing({
  lang,
  billing,
  setBilling,
  period,
  setPeriod,
  onStart,
  onPay,
  onFree,
}: {
  lang: Lang
  billing: Billing
  setBilling: (value: Billing) => void
  period: BillPeriod
  setPeriod: (value: BillPeriod) => void
  onStart: (job: RepurposeJob) => void
  onPay: (plan: PlanId) => void
  onFree: () => void
}) {
  const copy = t(lang)

  return (
    <div className="container">
      <section className="hero">
        <span className="kicker">{copy.heroKicker}</span>
        <h1 className="hero-title">{copy.heroTitle}</h1>
        <p className="lead">{copy.heroSubtitle}</p>
        <LaunchPanel lang={lang} onStart={onStart} />
      </section>

      <section className="section" id="features">
        <h2>{copy.featuresTitle}</h2>
        <p className="lead">{copy.featuresLead}</p>
        <div className="grid-4">
          <article className="card feature-card">
            <h3>{copy.featureScoreTitle}</h3>
            <p>{copy.featureScoreBody}</p>
          </article>
          <article className="card feature-card">
            <h3>{copy.featureFocusTitle}</h3>
            <p>{copy.featureFocusBody}</p>
          </article>
          <article className="card feature-card">
            <h3>{copy.featureCaptionsTitle}</h3>
            <p>{copy.featureCaptionsBody}</p>
          </article>
          <article className="card feature-card">
            <h3>{copy.featureExportTitle}</h3>
            <p>{copy.featureExportBody}</p>
          </article>
        </div>
      </section>

      <section className="section" id="how">
        <h2>{copy.howTitle}</h2>
        <p className="lead">{copy.howLead}</p>
        <div className="grid-4">
          {[copy.how1, copy.how2, copy.how3, copy.how4].map((label, index) => (
            <article className="card how-card" key={label}>
              <span className="mono muted">0{index + 1}</span>
              <h3>{label}</h3>
            </article>
          ))}
        </div>
      </section>

      <section className="section" id="pricing">
        <h2>{copy.pricingTitle}</h2>
        <p className="lead">{copy.pricingLead}</p>
        <div className="billing-toggle" role="group" aria-label={copy.pricingTitle}>
          <button className={billing === 'subscription' ? 'active' : ''} onClick={() => setBilling('subscription')}>
            {copy.subscription}
          </button>
          <button className={billing === 'pack' ? 'active' : ''} onClick={() => setBilling('pack')}>
            {copy.pack}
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
            const price = planPrice(plan, billing, period)
            const unit = plan.id === 'free' ? '' : billing === 'pack' ? copy.once : copy.perMonth
            return (
              <article className={`card plan-card ${plan.featured ? 'featured' : ''}`} key={plan.id}>
                {plan.featured && <span className="kicker">{copy.featured}</span>}
                <h3>{copy[plan.nameKey]}</h3>
                <p className="price">
                  {plan.id === 'free' ? `${formatPrice(0, lang)} / ${formatRub(0)}` : formatPrice(price, lang)}
                  {unit && <span className="muted price-unit">{unit}</span>}
                </p>
                {plan.id !== 'free' && <p className="muted mono">{formatRub(price)}</p>}
                {plan.id !== 'free' && billing === 'subscription' && period === 'yearly' && (
                  <p className="muted">{copy.billedYearly}</p>
                )}
                <p>{copy[plan.minutesKey]}</p>
                <p>{copy[plan.useKey]}</p>
                <button
                  className="btn btn-primary"
                  onClick={() => (plan.id === 'free' ? onFree() : onPay(plan.id))}
                >
                  {plan.id === 'free' ? copy.chooseFree : copy.pay}
                </button>
              </article>
            )
          })}
        </div>
      </section>
    </div>
  )
}

function Studio({
  lang,
  job,
  setJob,
  minutes,
  setMinutes,
  userId,
  authReady,
  onRequireAuth,
}: {
  lang: Lang
  job: RepurposeJob | null
  setJob: (job: RepurposeJob | null) => void
  minutes: number
  setMinutes: (value: number) => void
  userId: string | null
  authReady: boolean
  onRequireAuth: () => void
}) {
  const copy = t(lang)
  const [clips, setClips] = useState<ViralClip[]>([])
  const [stepIndex, setStepIndex] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editorId, setEditorId] = useState<string | null>(null)
  const [exportingId, setExportingId] = useState<string | null>(null)
  const startedFor = useRef<string>('')

  const editorClip = clips.find((clip) => clip.id === editorId) ?? null
  const progress = stepIndex < 0 ? 0 : Math.round(((stepIndex + 1) / STEPS.length) * 100)

  const runJob = async (nextJob: RepurposeJob) => {
    if (!authReady || !userId) {
      startedFor.current = ''
      if (authReady && !userId) onRequireAuth()
      return
    }
    setBusy(true)
    setError('')
    setClips([])
    setStepIndex(0)
    try {
      let duration = nextJob.sourceKind === 'youtube' || nextJob.sourceKind === 'vk' || nextJob.sourceKind === 'yandex' ? 240 : 0
      let width = 0
      let height = 0
      if (nextJob.sourceKind === 'file' || nextJob.sourceKind === 'direct' || nextJob.sourceKind === 'drive') {
        const meta = await readVideoMeta(nextJob.sourceUrl)
        duration = meta.duration
        width = meta.width
        height = meta.height
      }
      const profile = await fetchProfile(userId)
      if (duration > 20 * 60 && profile.credits <= 45) {
        setError(copy.freeLimit)
        setBusy(false)
        setStepIndex(-1)
        return
      }
      const cost = minutesForDuration(duration || 60)
      if (profile.credits < cost) {
        setError(copy.insufficient(cost))
        setBusy(false)
        setStepIndex(-1)
        return
      }
      for (let index = 0; index < STEPS.length; index += 1) {
        setStepIndex(index)
        await new Promise((resolve) => window.setTimeout(resolve, 700))
      }
      const resolved = resolveAspect(nextJob.aspect, {
        width,
        height,
        name: nextJob.sourceName,
        topic: nextJob.topic,
      })
      const nextClips = buildClips(nextJob, duration || 180, lang, resolved)
      setClips(nextClips)
      const spent = await spendProfileCredits(userId, cost, profile.credits)
      setMinutes(spent.credits)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      setError(copy.processFail)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!job) return
    const key = `${job.sourceUrl}:${job.clipLength}:${job.captionStyle}:${job.speechLang}:${job.aspect}:${job.topic || ''}`
    if (startedFor.current === key) return
    startedFor.current = key
    void runJob(job)
  }, [job, authReady, userId])

  const stepLabel = (step: ProcessStep) => {
    if (step === 'transcribe') return copy.how1
    if (step === 'moments') return copy.how2
    if (step === 'focus') return copy.how3
    return copy.how4
  }

  return (
    <div className="container studio-layout">
      <h1>{copy.studioTitle}</h1>
      <p className="muted">{copy.studioLead}</p>
      {userId && <p className="minutes-badge">{copy.minutesBadge(minutes)}</p>}
      {!job && <LaunchPanel lang={lang} onStart={setJob} />}
      {job && (
        <p className="muted">
          {copy.sourceLabel}: {job.sourceName}
        </p>
      )}
      {error && <div className="alert">{error}</div>}
      {(busy || clips.length > 0) && (
        <section className="card progress-card">
          <strong>{busy ? copy.processing : copy.clipsReady(clips.length)}</strong>
          <div className="step-list" style={{ marginTop: 12 }}>
            {STEPS.map((step, index) => {
              const state = index < stepIndex || (!busy && clips.length > 0) ? 'done' : index === stepIndex ? 'active' : ''
              return (
                <div className={`step ${state}`} key={step}>
                  <strong>{stepLabel(step)}</strong>
                  <div className="muted">
                    {state === 'done' ? copy.stepDone : state === 'active' ? copy.stepActive : copy.stepPending}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="progress-bar" aria-hidden="true">
            <span style={{ width: `${busy ? Math.max(12, progress) : 100}%` }} />
          </div>
        </section>
      )}
      {!job && !busy && <p className="muted">{copy.studioEmpty}</p>}
      <div className="clip-grid">
        {clips.map((clip) => (
          <ClipCard
            key={clip.id}
            lang={lang}
            job={job!}
            clip={clip}
            exporting={exportingId === clip.id}
            onChange={(next) =>
              setClips((current) => current.map((item) => (item.id === next.id ? next : item)))
            }
            onEdit={() => setEditorId(clip.id)}
            onDownload={async () => {
              if (!job || job.sourceKind === 'youtube' || job.sourceKind === 'vk' || job.sourceKind === 'yandex') {
                setError(copy.downloadNeedFile)
                return
              }
              setExportingId(clip.id)
              setError('')
              try {
                await exportClip1080(job.sourceUrl, clip)
              } catch (caught) {
                const message = caught instanceof Error ? caught.message : String(caught)
                console.error(message)
                setError(copy.exportFail)
              } finally {
                setExportingId(null)
              }
            }}
          />
        ))}
      </div>
      {editorClip && (
        <SubtitleEditor
          lang={lang}
          clip={editorClip}
          onClose={() => setEditorId(null)}
          onLiveChange={(next) => {
            setClips((current) => current.map((item) => (item.id === next.id ? next : item)))
          }}
          onSave={(next) => {
            setClips((current) => current.map((item) => (item.id === next.id ? next : item)))
            setEditorId(null)
          }}
        />
      )}
    </div>
  )
}

function RatioSwitch({
  lang,
  value,
  onChange,
}: {
  lang: Lang
  value: AspectRatio
  onChange: (value: AspectRatio) => void
}) {
  const copy = t(lang)
  return (
    <div className="ratio-switch" role="group" aria-label={copy.ratioSwitch}>
      {STUDIO_ASPECTS.map((item, index) => (
        <span key={item} className="ratio-item">
          {index > 0 && <span className="ratio-sep">|</span>}
          <button className={value === item ? 'active' : ''} type="button" onClick={() => onChange(item)}>
            {item}
          </button>
        </span>
      ))}
    </div>
  )
}

function FillSwitch({
  lang,
  value,
  onChange,
}: {
  lang: Lang
  value: FillMode
  onChange: (value: FillMode) => void
}) {
  const copy = t(lang)
  return (
    <div className="fill-switch" role="group" aria-label={copy.fillMode}>
      {FILL_MODES.map((item) => (
        <button key={item} className={`chip ${value === item ? 'active' : ''}`} type="button" onClick={() => onChange(item)}>
          {fillModeLabel(item, lang)}
        </button>
      ))}
    </div>
  )
}

function withAspect(clip: ViralClip, aspect: AspectRatio): ViralClip {
  return {
    ...clip,
    aspect,
    captions: { ...clip.captions, lift: captionLiftFor(aspect) },
  }
}

function ClipCard({
  lang,
  job,
  clip,
  exporting,
  onChange,
  onEdit,
  onDownload,
}: {
  lang: Lang
  job: RepurposeJob
  clip: ViralClip
  exporting: boolean
  onChange: (clip: ViralClip) => void
  onEdit: () => void
  onDownload: () => void
}) {
  const copy = t(lang)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const bgRef = useRef<HTMLVideoElement | null>(null)
  const [time, setTime] = useState(clip.start)
  const [copied, setCopied] = useState(false)
  const activeWord = clip.captions.words.find((word) => time >= word.start && time <= word.end)
  const playable = job.sourceKind !== 'youtube' && job.sourceKind !== 'vk'

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTime = () => {
      if (video.currentTime >= clip.end) video.currentTime = clip.start
      setTime(video.currentTime)
      if (bgRef.current && Math.abs(bgRef.current.currentTime - video.currentTime) > 0.2) {
        bgRef.current.currentTime = video.currentTime
      }
    }
    const onPlay = () => {
      void bgRef.current?.play()
    }
    const onPause = () => bgRef.current?.pause()
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    return () => {
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
    }
  }, [clip.end, clip.start, clip.fillMode])

  return (
    <article className="card clip-card">
      <span className="score-badge">{copy.virality(clip.score)}</span>
      <div className={`clip-stage ${clip.fillMode}`} data-aspect={clip.aspect}>
        {job.sourceKind === 'youtube' && job.youtubeId ? (
          <iframe
            title={clip.title}
            src={`https://www.youtube.com/embed/${job.youtubeId}?start=${Math.floor(clip.start)}&end=${Math.floor(clip.end)}&rel=0`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : job.sourceKind === 'vk' && job.vk ? (
          <iframe
            title={clip.title}
            src={`https://vk.com/video_ext.php?oid=${job.vk.oid}&id=${job.vk.id}&hd=2`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <>
            {clip.fillMode === 'blur' && (
              <video ref={bgRef} className="clip-bg" src={job.sourceUrl} muted playsInline aria-hidden="true" />
            )}
            <video
              ref={videoRef}
              className="clip-fg"
              src={job.sourceUrl}
              muted
              playsInline
              controls
              onPlay={(event) => {
                if (event.currentTarget.currentTime < clip.start || event.currentTarget.currentTime >= clip.end) {
                  event.currentTarget.currentTime = clip.start
                }
              }}
            />
          </>
        )}
        <div
          className={`caption-overlay ${job.captionStyle}`}
          style={{
            color: clip.captions.color,
            fontFamily: clip.captions.font,
            bottom: `${clip.captions.lift}%`,
            ['--highlight' as string]: clip.captions.highlight,
          }}
        >
          {clip.captions.words.map((word) => (
            <span
              key={`${word.text}-${word.start}`}
              className={`word ${activeWord?.start === word.start ? 'active' : ''}`}
              style={{ color: activeWord?.start === word.start ? clip.captions.highlight : clip.captions.color }}
            >
              {word.text}{' '}
            </span>
          ))}
        </div>
      </div>
      <RatioSwitch lang={lang} value={clip.aspect} onChange={(aspect) => onChange(withAspect(clip, aspect))} />
      {playable && <FillSwitch lang={lang} value={clip.fillMode} onChange={(fillMode) => onChange({ ...clip, fillMode })} />}
      <div className="clip-meta">
        <h3>{clip.title}</h3>
        <p className="timecode muted">
          {formatTimecode(clip.start)} – {formatTimecode(clip.end)}
        </p>
        <p>
          <strong>{copy.whyViral}.</strong> {clip.reason}
        </p>
        <div className="hashtags">
          {clip.hashtags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(clip.hashtags.join(' '))
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1600)
          }}
        >
          {copied ? copy.copiedTags : copy.copyTags}
        </button>
      </div>
      <div className="clip-actions">
        <button className="btn btn-ghost" type="button" onClick={onEdit}>
          {copy.editSubtitles}
        </button>
        <button className="btn btn-primary" type="button" disabled={exporting} onClick={onDownload}>
          {exporting ? copy.exporting : copy.download1080}
        </button>
      </div>
    </article>
  )
}

function SubtitleEditor({
  lang,
  clip,
  onClose,
  onLiveChange,
  onSave,
}: {
  lang: Lang
  clip: ViralClip
  onClose: () => void
  onLiveChange: (clip: ViralClip) => void
  onSave: (clip: ViralClip) => void
}) {
  const copy = t(lang)
  const [text, setText] = useState(clip.captions.text)
  const [font, setFont] = useState(clip.captions.font)
  const [color, setColor] = useState(clip.captions.color)
  const [highlight, setHighlight] = useState(clip.captions.highlight)
  const [lift, setLift] = useState(clip.captions.lift)

  return (
    <>
      <div className="editor-backdrop" onClick={onClose} />
      <aside className="editor-panel" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <h2 id="editor-title">{copy.editorTitle}</h2>
        <div className="field">
          <span className="field-label">{copy.ratioSwitch}</span>
          <RatioSwitch
            lang={lang}
            value={clip.aspect}
            onChange={(aspect) => {
              const next = withAspect(clip, aspect)
              setLift(next.captions.lift)
              onLiveChange(next)
            }}
          />
        </div>
        <div className="field">
          <span className="field-label">{copy.fillMode}</span>
          <FillSwitch lang={lang} value={clip.fillMode} onChange={(fillMode) => onLiveChange({ ...clip, fillMode })} />
        </div>
        <div className="field">
          <label htmlFor="caption-text">{copy.editorText}</label>
          <textarea id="caption-text" rows={5} value={text} onChange={(event) => setText(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="caption-font">{copy.editorFont}</label>
          <select id="caption-font" value={font} onChange={(event) => setFont(event.target.value)}>
            <option value="Montserrat">Montserrat ExtraBold</option>
            <option value="Rubik">Rubik Black</option>
            <option value="Unbounded">Unbounded</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="caption-color">{copy.editorColor}</label>
          <input id="caption-color" type="color" value={color} onChange={(event) => setColor(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="caption-highlight">{copy.editorHighlight}</label>
          <input
            id="caption-highlight"
            type="color"
            value={highlight}
            onChange={(event) => setHighlight(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="caption-lift">{copy.editorLift}</label>
          <input
            id="caption-lift"
            type="range"
            min={6}
            max={36}
            value={lift}
            onChange={(event) => setLift(Number(event.target.value))}
          />
          <p className="muted">{copy.editorLiftHint}</p>
        </div>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() =>
            onSave({
              ...rebuildCaptionWords(clip, text),
              captions: {
                ...rebuildCaptionWords(clip, text).captions,
                font,
                color,
                highlight,
                lift,
              },
            })
          }
        >
          {copy.saveSubtitles}
        </button>
        <button className="btn btn-ghost" type="button" onClick={onClose} style={{ marginTop: 10 }}>
          {copy.close}
        </button>
      </aside>
    </>
  )
}

const CHECKOUT_URLS = {
  ru: '',
  foreign: '',
}

const TEST_WALLETS = {
  trc20: 'TClipAiTestTRC20DemoWallet000000001',
  bep20: '0xC11A10000000000000000000000000000000BEEF',
}

function PayModal({
  lang,
  planId,
  billing,
  period,
  userId,
  minutes,
  onClose,
  onPaid,
}: {
  lang: Lang
  planId: PlanId
  billing: Billing
  period: BillPeriod
  userId: string | null
  minutes: number
  onClose: () => void
  onPaid: (nextMinutes: number) => void
}) {
  const copy = t(lang)
  const plan = PLANS.find((item) => item.id === planId)!
  const price = planPrice(plan, billing, period)
  const amount = formatPrice(price, lang)
  const rub = formatRub(price)
  const usdt = amount.replace('$', '')
  const unit = billing === 'pack' ? copy.once : copy.perMonth
  const minutesToAdd = planMinutes(planId)
  const [tab, setTab] = useState<PayTab>(lang === 'ru' ? 'ru' : 'foreign')
  const [net, setNet] = useState<CryptoNet>('trc20')
  const [step, setStep] = useState<'choose' | 'loading' | 'checkout' | 'crypto'>('choose')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const wallet = TEST_WALLETS[net]
  const provider = tab === 'ru' ? copy.ruHint : copy.foreignHint
  const checkoutUrl = tab === 'ru' ? CHECKOUT_URLS.ru : CHECKOUT_URLS.foreign

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const confirmMethod = () => {
    setError('')
    setStep('loading')
  }

  useEffect(() => {
    if (step !== 'loading') return
    const timer = window.setTimeout(() => {
      setStep(tab === 'crypto' ? 'crypto' : 'checkout')
    }, 1400)
    return () => window.clearTimeout(timer)
  }, [step, tab])

  const creditMinutes = async () => {
    setBusy(true)
    setError('')
    try {
      if (userId) {
        const profile = await addProfileMinutes(userId, minutesToAdd)
        onPaid(profile.credits)
        return
      }
      onPaid(minutes + minutesToAdd)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      setError(copy.payCreditError)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <h2>{step === 'checkout' ? copy.checkoutTitle : copy.payTitle}</h2>
        <p className="muted">
          {copy[plan.nameKey]} · {amount} {unit}
          {billing === 'subscription' ? ` · ${period === 'yearly' ? copy.yearly : copy.monthly}` : ` · ${copy.pack}`}
        </p>
        {step === 'choose' && (
          <>
            <p className="muted">{copy.payLead}</p>
            <div className="tabs">
              <button
                className={tab === 'ru' ? 'active' : ''}
                onClick={() => setTab('ru')}
              >
                {copy.tabRu}
              </button>
              <button
                className={tab === 'foreign' ? 'active' : ''}
                onClick={() => setTab('foreign')}
              >
                {copy.tabForeign}
              </button>
              <button
                className={tab === 'crypto' ? 'active' : ''}
                onClick={() => setTab('crypto')}
              >
                {copy.tabCrypto}
              </button>
            </div>
            {tab === 'ru' ? (
              <>
                <strong>{copy.ruHint}</strong>
                <p className="muted">{copy.ruBody}</p>
                <p className="crypto-amount">{copy.rubAmount(rub)}</p>
              </>
            ) : tab === 'foreign' ? (
              <>
                <strong>{copy.foreignHint}</strong>
                <p className="muted">{copy.foreignBody}</p>
                <p className="crypto-amount">{amount}</p>
              </>
            ) : (
              <>
                <strong>{copy.cryptoHint}</strong>
                <p className="muted">{copy.cryptoBody}</p>
                <p className="crypto-amount">{copy.cryptoAmount(usdt)}</p>
                <div className="crypto-nets">
                  <button className={net === 'bep20' ? 'active' : ''} onClick={() => setNet('bep20')}>
                    {copy.bep20}
                  </button>
                  <button className={net === 'trc20' ? 'active' : ''} onClick={() => setNet('trc20')}>
                    {copy.trc20}
                  </button>
                </div>
              </>
            )}
            <button className="btn btn-primary" type="button" onClick={confirmMethod}>
              {copy.confirmDemo}
            </button>
          </>
        )}
        {step === 'loading' && <p className="muted">{copy.payConnecting}</p>}
        {step === 'checkout' && (
          <div className="pay-actions">
            <p>{copy.checkoutLead(provider)}</p>
            <p className="muted">{copy.checkoutSlot(provider)}</p>
            {checkoutUrl ? (
              <a className="btn btn-primary" href={checkoutUrl} target="_blank" rel="noreferrer">
                {copy.openCheckout}
              </a>
            ) : (
              <button className="btn btn-ghost" type="button" disabled>
                {copy.openCheckout}
              </button>
            )}
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void creditMinutes()}>
              {copy.simulatePay}
            </button>
          </div>
        )}
        {step === 'crypto' && (
          <div className="pay-actions">
            <p className="crypto-amount">{copy.cryptoAmount(usdt)}</p>
            <div className="wallet-box">
              <span className="muted">
                {copy.walletLabel} · {net === 'bep20' ? copy.bep20 : copy.trc20}
              </span>
              <code>{wallet}</code>
            </div>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(wallet)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1600)
              }}
            >
              {copied ? copy.copiedWallet : copy.copyWallet}
            </button>
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void creditMinutes()}>
              {copy.paidCheck}
            </button>
          </div>
        )}
        {error && <div className="alert">{error}</div>}
        <button className="btn btn-ghost" style={{ marginTop: 12 }} onClick={onClose}>
          {copy.close}
        </button>
      </div>
    </div>
  )
}

function Legal({ lang, kind, onBack }: { lang: Lang; kind: 'privacy' | 'terms' | 'refund'; onBack: () => void }) {
  const copy = t(lang)
  const title = kind === 'privacy' ? copy.privacyTitle : kind === 'refund' ? copy.refundTitle : copy.termsTitle
  const body = kind === 'privacy' ? copy.privacyBody : kind === 'refund' ? copy.refundBody : copy.termsBody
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
