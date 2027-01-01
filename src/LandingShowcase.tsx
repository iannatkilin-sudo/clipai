import { useEffect, useState } from 'react'
import { t } from './i18n'
import type { Lang } from './types'

const DEMO_STAGES = ['link', 'moments', 'clip'] as const

export function HeroDemo({ lang }: { lang: Lang }) {
  const copy = t(lang)
  const [videoReady, setVideoReady] = useState(false)
  const [stage, setStage] = useState(0)

  useEffect(() => {
    if (videoReady) return
    const timer = window.setInterval(() => {
      setStage((current) => (current + 1) % DEMO_STAGES.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [videoReady])

  return (
    <div className="hero-demo" aria-label={copy.demoLabel}>
      <video
        className={`hero-demo-video ${videoReady ? 'ready' : ''}`}
        autoPlay
        loop
        muted
        playsInline
        onLoadedData={() => setVideoReady(true)}
        onError={() => setVideoReady(false)}
      >
        <source src="/demo.mp4" type="video/mp4" />
      </video>
      {!videoReady && (
        <div className={`demo-stage demo-${DEMO_STAGES[stage]}`}>
          <div className="demo-chrome">
            <span />
            <span />
            <span />
            <strong>klipmy.com</strong>
          </div>
          {stage === 0 && (
            <div className="demo-link">
              <em>{copy.demoStepLink}</em>
              <div className="demo-input">
                <span className="demo-typed">{copy.demoLinkSample}</span>
              </div>
              <div className="demo-progress">
                <i />
              </div>
            </div>
          )}
          {stage === 1 && (
            <div className="demo-moments">
              <em>{copy.demoStepMoments}</em>
              {[copy.demoMomentA, copy.demoMomentB, copy.demoMomentC].map((label, index) => (
                <div className={`demo-moment ${index === 1 ? 'active' : ''}`} key={label}>
                  <b />
                  <span>{label}</span>
                  <i style={{ width: `${58 + index * 12}%` }} />
                </div>
              ))}
            </div>
          )}
          {stage === 2 && (
            <div className="demo-clip-wrap">
              <em>{copy.demoStepClip}</em>
              <div className="demo-phone">
                <div className="demo-phone-frame">
                  <span className="demo-score">96/100</span>
                  <p>{copy.demoCaption}</p>
                </div>
              </div>
            </div>
          )}
          <div className="demo-dots" aria-hidden="true">
            {DEMO_STAGES.map((item, index) => (
              <span className={index === stage ? 'active' : ''} key={item} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function ResultsCarousel({ lang }: { lang: Lang }) {
  const copy = t(lang)
  const cards = [
    { theme: copy.examplePodcast, score: 96, duration: '0:42', caption: copy.exampleCaptionPodcast, tone: 'podcast' },
    { theme: copy.exampleInterview, score: 93, duration: '0:58', caption: copy.exampleCaptionInterview, tone: 'interview' },
    { theme: copy.exampleNets, score: 91, duration: '0:47', caption: copy.exampleCaptionNets, tone: 'nets' },
    { theme: copy.exampleInvest, score: 89, duration: '0:51', caption: copy.exampleCaptionInvest, tone: 'invest' },
    { theme: copy.exampleStandup, score: 94, duration: '0:39', caption: copy.exampleCaptionStandup, tone: 'standup' },
    { theme: copy.exampleLesson, score: 88, duration: '0:44', caption: copy.exampleCaptionLesson, tone: 'lesson' },
  ]

  return (
    <section className="section" id="examples">
      <h2>{copy.examplesTitle}</h2>
      <p className="lead">{copy.examplesLead}</p>
      <div className="examples-carousel" tabIndex={0} aria-label={copy.examplesTitle}>
        {cards.map((card) => (
          <article className="example-card" key={card.theme}>
            <div className={`example-cover ${card.tone}`}>
              <span className="score-badge score-high">{card.score}/100</span>
              <span className="example-duration">{card.duration}</span>
              <p className="example-caption">{card.caption}</p>
            </div>
            <strong>{card.theme}</strong>
          </article>
        ))}
      </div>
    </section>
  )
}

export function HowSchemes({ lang }: { lang: Lang }) {
  const copy = t(lang)
  const steps = [
    { title: copy.how1, kind: 'speech' },
    { title: copy.how2, kind: 'hooks' },
    { title: copy.how3, kind: 'frame' },
  ]

  return (
    <div className="grid-3 how-schemes">
      {steps.map((step, index) => (
        <article className="card how-card" key={step.kind}>
          <span className="mono muted">0{index + 1}</span>
          <div className={`how-scheme ${step.kind}`} aria-hidden="true">
            {step.kind === 'speech' && (
              <>
                <span className="wave" />
                <span className="wave" />
                <span className="wave" />
                <span className="wave" />
                <span className="wave" />
              </>
            )}
            {step.kind === 'hooks' && (
              <>
                <i className="hook-bar" />
                <i className="hook-bar active" />
                <i className="hook-bar" />
                <b className="hook-handle left" />
                <b className="hook-handle right" />
              </>
            )}
            {step.kind === 'frame' && (
              <>
                <span className="frame-wide" />
                <span className="frame-tall">
                  <em />
                </span>
              </>
            )}
          </div>
          <h3>{step.title}</h3>
        </article>
      ))}
    </div>
  )
}

export function PreviewEditorMock({ lang }: { lang: Lang }) {
  const copy = t(lang)
  const [rows, setRows] = useState([
    { id: 'a', title: copy.previewClipA, checked: true, start: 18, end: 62 },
    { id: 'b', title: copy.previewClipB, checked: true, start: 28, end: 70 },
    { id: 'c', title: copy.previewClipC, checked: false, start: 12, end: 54 },
  ])

  return (
    <section className="section" id="preview-edit">
      <h2>{copy.previewEditTitle}</h2>
      <p className="lead">{copy.previewEditLead}</p>
      <div className="card preview-mock">
        <div className="preview-mock-head">
          <strong>{copy.pickTitle}</strong>
          <span className="preview-free-badge">{copy.previewFreeBadge}</span>
        </div>
        {rows.map((row) => (
          <label className="preview-mock-row" key={row.id}>
            <input
              type="checkbox"
              checked={row.checked}
              onChange={() =>
                setRows((current) =>
                  current.map((item) => (item.id === row.id ? { ...item, checked: !item.checked } : item)),
                )
              }
            />
            <span>
              <strong>{row.title}</strong>
              <input
                type="range"
                min={0}
                max={100}
                value={row.start}
                onChange={(event) =>
                  setRows((current) =>
                    current.map((item) =>
                      item.id === row.id ? { ...item, start: Math.min(Number(event.target.value), item.end - 8) } : item,
                    ),
                  )
                }
              />
              <input
                type="range"
                min={0}
                max={100}
                value={row.end}
                onChange={(event) =>
                  setRows((current) =>
                    current.map((item) =>
                      item.id === row.id ? { ...item, end: Math.max(Number(event.target.value), item.start + 8) } : item,
                    ),
                  )
                }
              />
            </span>
          </label>
        ))}
      </div>
    </section>
  )
}

export function FaqAccordion({ lang }: { lang: Lang }) {
  const copy = t(lang)
  const [open, setOpen] = useState(0)
  const items = [
    { q: copy.faqSourcesQ, a: copy.faqSourcesA },
    { q: copy.faqMinutesQ, a: copy.faqMinutesA },
    { q: copy.faqRightsQ, a: copy.faqRightsA },
    { q: copy.faqPhoneQ, a: copy.faqPhoneA },
    { q: copy.faqPayQ, a: copy.faqPayA },
    { q: copy.faqTrialQ, a: copy.faqTrialA },
  ]

  return (
    <section className="section" id="faq">
      <h2>{copy.faqTitle}</h2>
      <div className="faq-list">
        {items.map((item, index) => {
          const expanded = open === index
          return (
            <article className={`card faq-item ${expanded ? 'open' : ''}`} key={item.q}>
              <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? -1 : index)}>
                <span>{item.q}</span>
                <em>{expanded ? '−' : '+'}</em>
              </button>
              {expanded && <p>{item.a}</p>}
            </article>
          )
        })}
      </div>
    </section>
  )
}
