import { useEffect, useRef, useState } from 'react'
import { AuthModal } from './AuthModal'
import {
  ASPECT_CHOICES,
  CAPTION_STYLES,
  CLIP_LENGTHS,
  PLANS,
  SPEECH_LANGS,
  aspectChoiceLabel,
  captionStyleLabel,
  clipLengthLabel,
  formatPrice,
  formatRub,
  planMinutes,
  planPrice,
  speechLangLabel,
  t,
} from './i18n'
import { addProfileMinutes, fetchProfile, saveProfilePlan } from './lib/profile'
import { ensureSession, supabase } from './lib/supabase'
import { FaqAccordion, HeroDemo, HowSchemes, PreviewEditorMock, ResultsCarousel } from './LandingShowcase'
import { minutesForDuration, parseSourceUrl } from './repurpose'
import { Studio, type RenderNotice } from './Studio'
import { readHashView, readLang, writeHash, writeLang } from './storage'
import type {
  BillPeriod,
  Billing,
  AspectChoice,
  CaptionStyle,
  ClipLength,
  CryptoNet,
  Lang,
  PayTab,
  PlanId,
  RepurposeJob,
  SpeechLang,
  View,
} from './types'

function readPlan(): PlanId {
  const value = localStorage.getItem('clipai-plan')
  return value === 'starter' || value === 'pro' ? value : 'free'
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
  const [plan, setPlan] = useState<PlanId>(() => readPlan())
  const [renderNotice, setRenderNotice] = useState<RenderNotice>({ active: false, ready: false, pct: 0 })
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
        setMinutes(profile.minutes)
        if (profile.plan === 'starter' || profile.plan === 'pro') {
          setPlan(profile.plan)
          localStorage.setItem('clipai-plan', profile.plan)
        }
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
            {userId && <span className="minutes-badge">{copy.minutesBadge(minutes)}</span>}
            {renderNotice.active && (
              <button className="btn btn-ghost" type="button" onClick={() => go('studio')}>
                {copy.renderBackground(renderNotice.pct)}
              </button>
            )}
            {renderNotice.ready && (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  setRenderNotice({ active: false, ready: false, pct: 0 })
                  go('studio')
                }}
              >
                {copy.renderReady}
              </button>
            )}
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
            minutes={minutes}
            userId={userId}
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
            plan={plan}
            onRequireAuth={() => openAuth('signup', copy.authGenerateHint)}
            onNeedPro={() => go('landing', 'pricing')}
            onUnlock={() => openAuth('signup', copy.authBonus)}
            onRenderNotice={setRenderNotice}
            LaunchPanel={LaunchPanel}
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
          onClose={() => setPayPlan(null)}
          onPaid={(nextMinutes) => {
            setMinutes(nextMinutes)
            if (payPlan === 'starter' || payPlan === 'pro') {
              setPlan(payPlan)
              localStorage.setItem('clipai-plan', payPlan)
              if (userId) void saveProfilePlan(userId, payPlan)
            }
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

function readSourceDuration(url: string) {
  return new Promise<number>((resolve) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.src = url
    video.onloadedmetadata = () => resolve(Number.isFinite(video.duration) ? video.duration : 0)
    video.onerror = () => resolve(0)
  })
}

function LaunchPanel({
  lang,
  minutes,
  onStart,
}: {
  lang: Lang
  minutes: number
  userId: string | null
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
  const [sourceSeconds, setSourceSeconds] = useState(0)
  const [longOpen, setLongOpen] = useState(false)
  const [pendingJob, setPendingJob] = useState<RepurposeJob | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const available = minutes
  const needMinutes = sourceSeconds > 0 ? minutesForDuration(sourceSeconds) : 0

  const takeFile = (next?: File) => {
    if (!next) return
    setFile(next)
    setTab('upload')
    setError('')
    const url = URL.createObjectURL(next)
    void readSourceDuration(url).then((duration) => {
      setSourceSeconds(duration)
      URL.revokeObjectURL(url)
    })
  }

  useEffect(() => {
    if (tab !== 'link') return
    const parsed = parseSourceUrl(link)
    if (!parsed) {
      setSourceSeconds(0)
      return
    }
    if (parsed.kind === 'direct' || parsed.kind === 'drive') {
      void readSourceDuration(parsed.url).then(setSourceSeconds)
      return
    }
    setSourceSeconds(parsed.kind === 'youtube' || parsed.kind === 'vk' || parsed.kind === 'yandex' ? 240 : 0)
  }, [link, tab])

  const startJob = (job: RepurposeJob, duration: number) => {
    if (duration > 90 * 60) {
      setPendingJob(job)
      setLongOpen(true)
      return
    }
    onStart(job)
  }

  const submit = () => {
    if (tab === 'upload') {
      if (!file) {
        setError(copy.needSource)
        return
      }
      startJob(
        {
          sourceUrl: URL.createObjectURL(file),
          sourceName: file.name,
          sourceKind: 'file',
          topic: topic.trim() || undefined,
          speechLang,
          clipLength,
          captionStyle,
          aspect,
        },
        sourceSeconds,
      )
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
    startJob(
      {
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
      },
      sourceSeconds,
    )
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
          <div className="style-previews">
            {CAPTION_STYLES.map((value) => (
              <button
                key={value}
                className={`style-preview ${value} ${captionStyle === value ? 'active' : ''}`}
                type="button"
                onClick={() => setCaptionStyle(value)}
              >
                <span className={`caption-sample ${value}`}>
                  {value === 'karaoke'
                    ? copy.stylePreview.split(' ').map((word) => (
                        <span className="karaoke-word" key={word}>
                          {word}{' '}
                        </span>
                      ))
                    : copy.stylePreview}
                </span>
                <strong>{captionStyleLabel(value, lang)}</strong>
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
        {needMinutes > 0 && <p className="muted render-cost">{copy.renderCost(needMinutes, available)}</p>}
      </div>
      {longOpen && pendingJob && (
        <div className="modal-backdrop" onClick={() => setLongOpen(false)}>
          <div className="card modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <h2>{copy.longTitle}</h2>
            <p className="muted">{copy.longBody}</p>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setLongOpen(false)
                onStart({ ...pendingJob, segmentLimit: 60 * 60 })
              }}
            >
              {copy.longSplit}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setLongOpen(false)}>
              {copy.close}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Landing({
  lang,
  billing,
  setBilling,
  period,
  setPeriod,
  minutes,
  userId,
  onStart,
  onPay,
  onFree,
}: {
  lang: Lang
  billing: Billing
  setBilling: (value: Billing) => void
  period: BillPeriod
  setPeriod: (value: BillPeriod) => void
  minutes: number
  userId: string | null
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
        <HeroDemo lang={lang} />
        <h2 className="studio-form-title">{copy.studioTitle}</h2>
        <LaunchPanel lang={lang} minutes={minutes} userId={userId} onStart={onStart} />
      </section>

      <ResultsCarousel lang={lang} />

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
        <HowSchemes lang={lang} />
      </section>

      <PreviewEditorMock lang={lang} />

      <section className="section" id="compare">
        <h2>{copy.compareTitle}</h2>
        <div className="card compare-table" role="table">
          <div className="compare-row head" role="row">
            <span>{copy.compareFeature}</span>
            <span>{copy.compareUs}</span>
            <span>{copy.compareThem}</span>
          </div>
          <div className="compare-row" role="row">
            <span>{copy.comparePay}</span>
            <span>{copy.comparePayUs}</span>
            <span>{copy.comparePayThem}</span>
          </div>
          <div className="compare-row" role="row">
            <span>{copy.compareLang}</span>
            <span>{copy.compareLangUs}</span>
            <span>{copy.compareLangThem}</span>
          </div>
          <div className="compare-row" role="row">
            <span>{copy.compareTransparency}</span>
            <span>{copy.compareTransparencyUs}</span>
            <span>{copy.compareTransparencyThem}</span>
          </div>
          <div className="compare-row" role="row">
            <span>{copy.comparePrice}</span>
            <span>{copy.comparePriceUs}</span>
            <span>{copy.comparePriceThem}</span>
          </div>
        </div>
        <p className="compare-note">{copy.compareNote}</p>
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

      <FaqAccordion lang={lang} />
    </div>
  )
}

const CHECKOUT_URLS = {
  ru: '',
  foreign: '',
  stars: '',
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
  onClose,
  onPaid,
}: {
  lang: Lang
  planId: PlanId
  billing: Billing
  period: BillPeriod
  userId: string | null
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
  const provider = tab === 'ru' ? copy.ruHint : tab === 'stars' ? copy.starsHint : copy.foreignHint
  const checkoutUrl = tab === 'ru' ? CHECKOUT_URLS.ru : tab === 'stars' ? CHECKOUT_URLS.stars : CHECKOUT_URLS.foreign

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
      if (!userId) {
        setError(copy.payNeedAuth)
        return
      }
      const profile = await addProfileMinutes(userId, minutesToAdd)
      onPaid(profile.minutes)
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
              <button
                className={tab === 'stars' ? 'active' : ''}
                onClick={() => setTab('stars')}
              >
                {copy.tabStars}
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
            ) : tab === 'stars' ? (
              <>
                <strong>{copy.starsHint}</strong>
                <p className="muted">{copy.starsBody}</p>
                <p className="crypto-amount">{copy.starsAmount(amount)}</p>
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
