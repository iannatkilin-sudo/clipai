import { useEffect, useRef, useState, type ReactNode } from 'react'
import { captionLiftFor, resolveAspect } from './aspect'
import { exportClip1080 } from './exportClip'
import {
  FILL_MODES,
  STUDIO_ASPECTS,
  fillModeLabel,
  t,
} from './i18n'
import {
  clipList,
  getJobStatus,
  isAbortError,
  mediaUrl,
  renderClips,
  startAnalyze,
  wait,
  type BackendClip,
} from './lib/clipApi'
import { fetchProfile, spendProfileMinutes } from './lib/profile'
import { MUSIC_CATEGORIES, MUSIC_TRACKS, playMusicPreview, setMusicPreviewVolume, stopMusicPreview } from './music'
import { clipsForJob, formatTimecode, markDuplicates, minutesForDuration, rebuildCaptionWords, retimedClip } from './repurpose'
import type {
  AspectRatio,
  FillMode,
  Lang,
  MusicCategory,
  PlanId,
  ProcessStep,
  RepurposeJob,
  StudioPhase,
  ViralClip,
} from './types'

const ANALYZE_STEPS: ProcessStep[] = ['load', 'whisper', 'hooks']
const RENDER_STEPS: ProcessStep[] = ['load', 'whisper', 'hooks', 'frame', 'assemble']
const EMOJI_CHOICES = ['🔥', '⚡', '💡', '🎯', '✨', '🚀']
const BROLL_SWAP = ['Крупный план', 'Схема', 'Перебивка', 'Акцент']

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

function formatEta(total: number) {
  const safe = Math.max(0, Math.round(total))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function sourceKey(job: RepurposeJob, seconds: number) {
  return `${job.sourceName}|${job.sourceKind}|${Math.round(seconds)}`
}

function usesBackend(job: RepurposeJob) {
  return job.sourceKind !== 'file' && /^https?:\/\//i.test(job.sourceUrl)
}

function analyzeLanguage(job: RepurposeJob, lang: Lang) {
  if (job.speechLang === 'en' || job.speechLang === 'ru') return job.speechLang
  return lang
}

function analyzeAspect(job: RepurposeJob) {
  return job.aspect === 'auto' ? '9:16' : job.aspect
}

function backendStageIndex(status: string) {
  const value = status.toLowerCase()
  if (value === 'transcribing') return 1
  if (value === 'analyzing' || value === 'ready_for_selection') return 2
  return 0
}

function isReadyStatus(status: string) {
  const value = status.toLowerCase()
  return value === 'ready_for_selection' || value === 'ready' || value === 'done' || value === 'completed'
}

function isRenderDone(status: string, clips: BackendClip[]) {
  const value = status.toLowerCase()
  if (value === 'done' || value === 'completed' || value === 'rendered' || value === 'ready') return true
  return clips.some((clip) => Boolean(clip.video_url))
}

function isErrorStatus(status: string) {
  const value = status.toLowerCase()
  return value === 'error' || value === 'failed'
}

function clipScore(clip: BackendClip) {
  const score = Number(clip.score ?? clip.virality ?? clip.virality_score ?? 0)
  return Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0
}

function mapBackendClip(clip: BackendClip, index: number, job: RepurposeJob, lang: Lang): ViralClip {
  const start = Number(clip.start ?? clip.start_time ?? 0)
  const end = Number(clip.end ?? clip.end_time ?? start + 15)
  const title = clip.title?.trim() || (lang === 'ru' ? `Клип ${index + 1}` : `Clip ${index + 1}`)
  const score = clipScore(clip)
  const aspect = resolveAspect(job.aspect, { width: 0, height: 0, name: job.sourceName, topic: job.topic })
  return {
    id: String(clip.id || `clip-${index + 1}`),
    title,
    start: Number.isFinite(start) ? start : 0,
    end: Number.isFinite(end) && end > start ? end : start + 15,
    score,
    reason: clip.reason || title,
    breakdown: {
      hook: Math.min(99, score + 1),
      retention: Math.max(70, score - 2),
      value: Math.max(68, score - 3),
    },
    hashtags: Array.isArray(clip.hashtags) ? clip.hashtags : [],
    aspect,
    fillMode: 'focus',
    autoZoom: true,
    broll: false,
    inserts: [],
    musicId: null,
    musicVolume: 0.12,
    hookTitle: false,
    hookText: title,
    uniquify: false,
    thumbnailUrl: mediaUrl(clip.thumbnail_url),
    videoUrl: clip.video_url ? mediaUrl(clip.video_url) : undefined,
    captions: {
      text: title,
      font: 'Montserrat',
      color: '#FFFFFF',
      highlight: '#FDE047',
      lift: 18,
      words: [],
      autoEmoji: false,
      emoji: '',
    },
  }
}

function watermarkForPlan(plan: PlanId, guest: boolean) {
  return guest || plan === 'free'
}

export type RenderNotice = {
  active: boolean
  ready: boolean
  pct: number
}

export function Studio({
  lang,
  job,
  setJob,
  minutes,
  setMinutes,
  userId,
  authReady,
  plan,
  onNeedPro,
  onUnlock,
  onRenderNotice,
  LaunchPanel,
}: {
  lang: Lang
  job: RepurposeJob | null
  setJob: (job: RepurposeJob | null) => void
  minutes: number
  setMinutes: (value: number) => void
  userId: string | null
  authReady: boolean
  plan: PlanId
  onRequireAuth: () => void
  onNeedPro: () => void
  onUnlock: () => void
  onRenderNotice: (notice: RenderNotice) => void
  LaunchPanel: (props: {
    lang: Lang
    minutes: number
    userId: string | null
    onStart: (job: RepurposeJob) => void
  }) => ReactNode
}) {
  const copy = t(lang)
  const guest = !userId
  const [phase, setPhase] = useState<StudioPhase>('idle')
  const [moments, setMoments] = useState<ViralClip[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [clips, setClips] = useState<ViralClip[]>([])
  const [duration, setDuration] = useState(180)
  const [sourceSeconds, setSourceSeconds] = useState(0)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [stepIndex, setStepIndex] = useState(-1)
  const [pct, setPct] = useState(0)
  const [eta, setEta] = useState(0)
  const [collapsed, setCollapsed] = useState(false)
  const [error, setError] = useState('')
  const [editorId, setEditorId] = useState<string | null>(null)
  const [exportingId, setExportingId] = useState<string | null>(null)
  const [longOpen, setLongOpen] = useState(false)
  const startedFor = useRef('')
  const abortRef = useRef<AbortController | null>(null)
  const [backendJobId, setBackendJobId] = useState('')
  const [paidSources, setPaidSources] = useState<string[]>([])
  const editorClip = clips.find((clip) => clip.id === editorId) ?? moments.find((clip) => clip.id === editorId) ?? null
  const lockedCount = moments.filter((clip) => clip.locked).length
  const sourceMinutes = sourceSeconds > 0 ? minutesForDuration(sourceSeconds) : 0
  const paidKey = job ? sourceKey(job, sourceSeconds) : ''
  const alreadyPaid = Boolean(paidKey && paidSources.includes(paidKey))
  const cost = guest || alreadyPaid ? 0 : sourceMinutes
  const shortfall = Boolean(userId && cost > minutes)

  const backendFlow = Boolean(job && usesBackend(job))
  const stepLabel = (step: ProcessStep) => {
    if (backendFlow && phase === 'analyze') {
      if (step === 'load') return copy.stepDownloading
      if (step === 'whisper') return copy.stepTranscribing
      return copy.stepAnalyzing
    }
    if (backendFlow && phase === 'render') return copy.stepRendering
    if (step === 'load') return copy.stepLoad
    if (step === 'whisper') return copy.stepWhisper
    if (step === 'hooks') return copy.stepHooks
    if (step === 'frame') return copy.stepFrame
    return copy.stepAssemble
  }

  const runSteps = async (steps: ProcessStep[], seconds: number) => {
    setStepIndex(0)
    setPct(4)
    setEta(seconds)
    const started = Date.now()
    for (let index = 0; index < steps.length; index += 1) {
      setStepIndex(index)
      const slice = seconds / steps.length
      const until = Date.now() + slice * 1000
      while (Date.now() < until) {
        const elapsed = (Date.now() - started) / 1000
        setEta(Math.max(0, seconds - elapsed))
        setPct(Math.min(96, Math.round((elapsed / seconds) * 100)))
        await new Promise((resolve) => window.setTimeout(resolve, 200))
      }
    }
    setPct(100)
    setEta(0)
    setStepIndex(steps.length)
  }

  const applyFoundClips = (found: ViralClip[], nextDuration: number) => {
    const marked = markDuplicates(found).map((clip, index) => ({
      ...clip,
      locked: guest && index >= 3,
      watermark: watermarkForPlan(plan, guest),
    }))
    setDuration(nextDuration > 0 ? nextDuration : 180)
    setSourceSeconds(nextDuration > 0 ? nextDuration : 180)
    setMoments(marked)
    setSelected(
      marked
        .filter((clip) => !clip.locked && !clip.duplicate)
        .slice(0, guest ? 3 : marked.length)
        .map((clip) => clip.id),
    )
    setPhase('pick')
  }

  const pollUntil = async (
    jobId: string,
    signal: AbortSignal,
    isDone: (status: string, clips: BackendClip[]) => boolean,
  ) => {
    while (!signal.aborted) {
      const snapshot = await getJobStatus(jobId)
      const clips = clipList(snapshot)
      const progress = Math.max(0, Math.min(100, Math.round(Number(snapshot.progress ?? 0))))
      setPct(progress)
      setStepIndex(backendStageIndex(snapshot.status))
      if (isErrorStatus(snapshot.status)) {
        throw new Error(snapshot.error || snapshot.detail || copy.processFail)
      }
      if (isDone(snapshot.status, clips)) return snapshot
      await wait(2000, signal)
    }
    throw new DOMException('Aborted', 'AbortError')
  }

  const analyze = async (nextJob: RepurposeJob) => {
    if (!authReady) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setError('')
    setClips([])
    setMoments([])
    setBackendJobId('')
    setCollapsed(false)
    setPhase('analyze')
    setStepIndex(0)
    setPct(4)
    setEta(0)
    try {
      if (usesBackend(nextJob)) {
        const jobId = await startAnalyze({
          url: nextJob.sourceUrl,
          language: analyzeLanguage(nextJob, lang),
          keywords: nextJob.topic || '',
          aspect_ratio: analyzeAspect(nextJob),
          subtitle_style: nextJob.captionStyle,
        })
        if (controller.signal.aborted) return
        setBackendJobId(jobId)
        const snapshot = await pollUntil(jobId, controller.signal, (status) => isReadyStatus(status))
        const found = clipList(snapshot).map((clip, index) => mapBackendClip(clip, index, nextJob, lang))
        if (found.length === 0) throw new Error(copy.processFail)
        const nextDuration = Number(snapshot.duration || 0) || Math.max(...found.map((clip) => clip.end), 180)
        if (nextDuration > 90 * 60 && !nextJob.segmentLimit) {
          setLongOpen(true)
          setPhase('idle')
          return
        }
        setPct(100)
        setStepIndex(3)
        applyFoundClips(found, nextDuration)
        return
      }

      let nextDuration =
        nextJob.sourceKind === 'youtube' || nextJob.sourceKind === 'vk' || nextJob.sourceKind === 'yandex' ? 240 : 0
      let width = 0
      let height = 0
      if (nextJob.sourceKind === 'file' || nextJob.sourceKind === 'direct' || nextJob.sourceKind === 'drive') {
        const meta = await readVideoMeta(nextJob.sourceUrl)
        nextDuration = meta.duration
        width = meta.width
        height = meta.height
      }
      if ((nextDuration || 0) > 90 * 60 && !nextJob.segmentLimit) {
        setLongOpen(true)
        setPhase('idle')
        return
      }
      await runSteps(ANALYZE_STEPS, 6)
      const resolved = resolveAspect(nextJob.aspect, {
        width,
        height,
        name: nextJob.sourceName,
        topic: nextJob.topic,
      })
      const found = clipsForJob(nextJob, nextDuration || 180, lang, resolved)
      applyFoundClips(found, nextDuration > 0 ? nextDuration : 180)
    } catch (caught) {
      if (isAbortError(caught)) return
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      setError(message && message !== copy.processFail ? copy.processFailDetail(message) : copy.processFail)
      setPhase('idle')
    }
  }

  const renderSelected = async () => {
    if (!job) return
    const chosen = moments.filter((clip) => selected.includes(clip.id) && !clip.locked)
    if (chosen.length === 0) return
    if (shortfall) {
      setError(copy.insufficientBalance)
      return
    }
    setError('')
    setPhase('render')
    setCollapsed(false)
    onRenderNotice({ active: true, ready: false, pct: 4 })
    try {
      if (userId && cost > 0) {
        const profile = await fetchProfile(userId)
        if (profile.minutes < cost) {
          setError(copy.insufficientBalance)
          setPhase('pick')
          onRenderNotice({ active: false, ready: false, pct: 0 })
          return
        }
      }

      if (usesBackend(job) && backendJobId) {
        abortRef.current?.abort()
        const controller = new AbortController()
        abortRef.current = controller
        const watermark = watermarkForPlan(plan, guest)
        setStepIndex(0)
        setPct(8)
        const rendered = await renderClips(
          backendJobId,
          chosen.map((clip) => ({
            id: clip.id,
            start: clip.start,
            end: clip.end,
            title: clip.title,
            aspect_ratio: clip.aspect,
            crop_mode: clip.fillMode === 'blur' ? 'blur' : 'center',
            watermark,
            subtitles: clip.captions.words,
          })),
        )
        let readyClips = clipList(rendered)
        if (!isRenderDone(rendered.status || '', readyClips)) {
          const snapshot = await pollUntil(backendJobId, controller.signal, (status, clips) => isRenderDone(status, clips))
          readyClips = clipList(snapshot)
        }
        const byId = new Map(readyClips.map((clip, index) => [String(clip.id || `clip-${index + 1}`), clip]))
        const nextClips = chosen.map((clip, index) => {
          const remote = byId.get(clip.id) || readyClips[index]
          return {
            ...clip,
            watermark,
            locked: false,
            thumbnailUrl: remote?.thumbnail_url ? mediaUrl(remote.thumbnail_url) : clip.thumbnailUrl,
            videoUrl: remote?.video_url ? mediaUrl(remote.video_url) : clip.videoUrl,
          }
        })
        if (nextClips.some((clip) => !clip.videoUrl)) {
          throw new Error(copy.processFail)
        }
        if (userId && cost > 0) {
          const profile = await fetchProfile(userId)
          const spent = await spendProfileMinutes(userId, cost, profile.minutes)
          setMinutes(spent.minutes)
          const nextKey = sourceKey(job, sourceSeconds)
          setPaidSources((current) => (current.includes(nextKey) ? current : [...current, nextKey]))
        }
        setPct(100)
        setClips(nextClips)
        setPhase('ready')
        onRenderNotice({ active: false, ready: true, pct: 100 })
        return
      }

      await runSteps(RENDER_STEPS, Math.max(8, chosen.length * 3))
      if (userId && cost > 0) {
        const profile = await fetchProfile(userId)
        const spent = await spendProfileMinutes(userId, cost, profile.minutes)
        setMinutes(spent.minutes)
        const nextKey = sourceKey(job, sourceSeconds)
        setPaidSources((current) => (current.includes(nextKey) ? current : [...current, nextKey]))
      }
      setClips(chosen.map((clip) => ({ ...clip, watermark: guest, locked: false })))
      setPhase('ready')
      onRenderNotice({ active: false, ready: true, pct: 100 })
    } catch (caught) {
      if (isAbortError(caught)) return
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error(message)
      setError(message && message !== copy.processFail ? copy.processFailDetail(message) : copy.processFail)
      setPhase('pick')
      onRenderNotice({ active: false, ready: false, pct: 0 })
    }
  }

  useEffect(() => {
    if (!job || !authReady) return
    const key = `${job.sourceUrl}:${job.clipLength}:${job.captionStyle}:${job.speechLang}:${job.aspect}:${job.segmentLimit || 0}:${job.topic || ''}:${userId || 'guest'}`
    if (startedFor.current === key) return
    startedFor.current = key
    void analyze(job)
    return () => {
      abortRef.current?.abort()
      startedFor.current = ''
    }
  }, [job, authReady, userId])

  useEffect(() => {
    if (!userId || moments.length === 0) return
    setMoments((current) => current.map((clip) => ({ ...clip, locked: false, watermark: false })))
    setClips((current) => current.map((clip) => ({ ...clip, locked: false, watermark: false })))
  }, [userId])

  useEffect(() => {
    if (phase !== 'render') return
    onRenderNotice({ active: true, ready: false, pct })
  }, [pct, phase])

  const updateClip = (next: ViralClip) => {
    setClips((current) => markDuplicates(current.map((item) => (item.id === next.id ? next : item))))
    setMoments((current) => markDuplicates(current.map((item) => (item.id === next.id ? next : item))))
  }

  const steps = phase === 'analyze' ? ANALYZE_STEPS : backendFlow ? (['assemble'] as ProcessStep[]) : RENDER_STEPS
  const showProgress = (phase === 'analyze' || phase === 'render') && !collapsed

  return (
    <div className="container studio-layout">
      <h1>{copy.studioTitle}</h1>
      <p className="muted">{copy.studioLead}</p>
      <p className="minutes-badge">{copy.minutesBadge(minutes)}</p>
      {!job && <LaunchPanel lang={lang} minutes={minutes} userId={userId} onStart={setJob} />}
      {longOpen && job && (
        <div className="modal-backdrop" onClick={() => setLongOpen(false)}>
          <div className="card modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <h2>{copy.longTitle}</h2>
            <p className="muted">{copy.longBody}</p>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setLongOpen(false)
                startedFor.current = ''
                setJob({ ...job, segmentLimit: 60 * 60 })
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
      {job && (
        <p className="muted">
          {copy.sourceLabel}: {job.sourceName}
        </p>
      )}
      {error && <div className="alert">{error}</div>}
      {collapsed && (phase === 'analyze' || phase === 'render') && (
        <div className="alert">{copy.renderBackground(pct)}</div>
      )}
      {showProgress && (
        <section className="card progress-card">
          <div className="progress-head">
            <strong>{phase === 'analyze' ? copy.processing : copy.renderSelected}</strong>
            <span>{pct}%</span>
          </div>
          {!backendFlow && <p className="muted">{copy.renderEta(formatEta(eta))}</p>}
          <div className="step-list" style={{ marginTop: 12 }}>
            {steps.map((step, index) => {
              const state = index < stepIndex ? 'done' : index === stepIndex ? 'active' : ''
              return (
                <div className={`step ${state}`} key={step}>
                  <strong>{stepLabel(step)}</strong>
                  <div className="muted">{state === 'done' ? copy.stepDone : state === 'active' ? copy.stepActive : copy.stepPending}</div>
                </div>
              )
            })}
          </div>
          <div className="progress-bar" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </div>
          {phase === 'render' && (
            <button className="btn btn-ghost" type="button" onClick={() => setCollapsed(true)}>
              {copy.collapseRender}
            </button>
          )}
        </section>
      )}
      {phase === 'pick' && (
        <section className="card pick-card">
          <h2>{copy.pickTitle}</h2>
          <p className="muted">{copy.pickLead}</p>
          {guest && <div className="alert">{copy.guestLocked(lockedCount)}</div>}
          <div className="moment-list">
            {[...moments]
              .sort((a, b) => Number(Boolean(a.duplicate)) - Number(Boolean(b.duplicate)) || b.score - a.score)
              .map((clip) => (
              <article className={`moment-row ${clip.locked ? 'locked' : ''} ${clip.duplicate ? 'duplicate' : ''}`} key={clip.id}>
                <div className="moment-card-head">
                  {clip.thumbnailUrl ? (
                    <img className="moment-thumb" src={clip.thumbnailUrl} alt={clip.title} />
                  ) : null}
                  <div className="moment-card-copy">
                    <label className="moment-check">
                      <input
                        type="checkbox"
                        checked={selected.includes(clip.id)}
                        disabled={clip.locked}
                        onChange={() =>
                          setSelected((current) =>
                            current.includes(clip.id) ? current.filter((id) => id !== clip.id) : [...current, clip.id],
                          )
                        }
                      />
                      <span>
                        <strong>{clip.title}</strong>
                        {clip.duplicate && (
                          <em className="dup-badge" title={copy.duplicateHint}>
                            {copy.duplicateBadge}
                          </em>
                        )}
                        <em className={`score-badge score-${clip.score >= 95 ? 'high' : clip.score >= 90 ? 'mid' : 'low'}`}>
                          {copy.virality(clip.score)}
                        </em>
                      </span>
                    </label>
                    <p className="timecode muted">
                      {formatTimecode(clip.start)} – {formatTimecode(clip.end)}
                    </p>
                  </div>
                </div>
                {!clip.locked && (
                  <>
                    <div className="trim-row">
                      <button
                        className="btn btn-ghost nudge-btn"
                        type="button"
                        onClick={() => updateClip(retimedClip(clip, Math.max(0, Math.min(clip.end - 3, clip.start - 1)), clip.end))}
                      >
                        {copy.nudgeMinus}
                      </button>
                      <span>{formatTimecode(clip.start)}</span>
                      <input
                        type="range"
                        min={0}
                        max={duration}
                        step={0.1}
                        value={clip.start}
                        onChange={(event) => {
                          const start = Math.min(Number(event.target.value), clip.end - 3)
                          updateClip(retimedClip(clip, start, clip.end))
                        }}
                      />
                      <button
                        className="btn btn-ghost nudge-btn"
                        type="button"
                        onClick={() =>
                          updateClip(retimedClip(clip, Math.min(clip.end - 3, clip.start + 1), clip.end))
                        }
                      >
                        {copy.nudgePlus}
                      </button>
                    </div>
                    <div className="trim-row">
                      <button
                        className="btn btn-ghost nudge-btn"
                        type="button"
                        onClick={() =>
                          updateClip(retimedClip(clip, clip.start, Math.max(clip.start + 3, clip.end - 1)))
                        }
                      >
                        {copy.nudgeMinus}
                      </button>
                      <span>{formatTimecode(clip.end)}</span>
                      <input
                        type="range"
                        min={0}
                        max={duration}
                        step={0.1}
                        value={clip.end}
                        onChange={(event) => {
                          const end = Math.max(Number(event.target.value), clip.start + 3)
                          updateClip(retimedClip(clip, clip.start, end))
                        }}
                      />
                      <button
                        className="btn btn-ghost nudge-btn"
                        type="button"
                        onClick={() =>
                          updateClip(retimedClip(clip, clip.start, Math.min(duration, clip.end + 1)))
                        }
                      >
                        {copy.nudgePlus}
                      </button>
                    </div>
                    {job && (
                      <ExcerptPreview
                        lang={lang}
                        job={job}
                        clip={clip}
                        playing={previewId === clip.id}
                        onToggle={() => setPreviewId((current) => (current === clip.id ? null : clip.id))}
                      />
                    )}
                  </>
                )}
                {clip.locked && <span className="lock-mark">🔒</span>}
              </article>
            ))}
          </div>
          <div className="render-summary-row">
            <p className="render-summary">{copy.renderSummary(sourceMinutes, minutes)}</p>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => {
                const duplicateIds = moments.filter((clip) => clip.duplicate && !clip.locked).map((clip) => clip.id)
                const anySelected = duplicateIds.some((id) => selected.includes(id))
                setSelected((current) =>
                  anySelected
                    ? current.filter((id) => !duplicateIds.includes(id))
                    : [...new Set([...current, ...duplicateIds])],
                )
              }}
            >
              {copy.toggleDuplicates}
            </button>
          </div>
          <p className="muted">{copy.costNote}</p>
          {shortfall && <div className="alert">{copy.insufficientBalance}</div>}
          <button
            className="btn btn-primary"
            type="button"
            disabled={selected.length === 0 || shortfall}
            onClick={() => void renderSelected()}
          >
            {copy.renderSelected}
          </button>
          {guest && (
            <button className="btn btn-primary guest-cta" type="button" onClick={onUnlock}>
              {copy.guestUnlock}
            </button>
          )}
        </section>
      )}
      {!job && phase === 'idle' && <p className="muted">{copy.studioEmpty}</p>}
      {phase === 'ready' && (
        <>
          {guest && <div className="alert">{copy.guestLocked(lockedCount)}</div>}
          <div className="clip-grid">
            {[...clips]
              .sort((a, b) => Number(Boolean(a.duplicate)) - Number(Boolean(b.duplicate)) || b.score - a.score)
              .map((clip) => (
              <ClipCard
                key={clip.id}
                lang={lang}
                job={job!}
                clip={clip}
                plan={plan}
                exporting={exportingId === clip.id}
                onChange={updateClip}
                onEdit={() => setEditorId(clip.id)}
                onUnlock={onUnlock}
                onNeedPro={onNeedPro}
                onDownload={async (uhd, watermark) => {
                  if (clip.videoUrl) {
                    const link = document.createElement('a')
                    link.href = clip.videoUrl
                    link.download = `${clip.title || 'clip'}.mp4`
                    link.target = '_blank'
                    link.rel = 'noreferrer'
                    link.click()
                    return
                  }
                  if (!job || job.sourceKind === 'youtube' || job.sourceKind === 'vk' || job.sourceKind === 'yandex') {
                    setError(copy.downloadNeedFile)
                    return
                  }
                  if (uhd && plan !== 'pro') {
                    setError(copy.download4kPro)
                    return
                  }
                  setExportingId(clip.id)
                  setError('')
                  try {
                    await exportClip1080(job.sourceUrl, clip, {
                      watermark: watermark ?? Boolean(clip.watermark),
                      uhd,
                    })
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
            {guest &&
              moments
                .filter((clip) => clip.locked)
                .map((clip) => (
                  <article className="card clip-card locked-card" key={`locked-${clip.id}`}>
                    <div className="locked-preview">
                      <span>🔒</span>
                      <strong>{clip.title}</strong>
                      <em>{clip.score}/100</em>
                    </div>
                    <button className="btn btn-primary" type="button" onClick={onUnlock}>
                      {copy.guestUnlock}
                    </button>
                  </article>
                ))}
          </div>
        </>
      )}
      {editorClip && job && (
        <ClipEditor
          lang={lang}
          clip={editorClip}
          onClose={() => {
            stopMusicPreview()
            setEditorId(null)
          }}
          onLiveChange={updateClip}
          onSave={(next) => {
            stopMusicPreview()
            updateClip(next)
            setEditorId(null)
          }}
        />
      )}
    </div>
  )
}

function ExcerptPreview({
  lang,
  job,
  clip,
  playing,
  onToggle,
}: {
  lang: Lang
  job: RepurposeJob
  clip: ViralClip
  playing: boolean
  onToggle: () => void
}) {
  const copy = t(lang)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const stopRef = useRef(onToggle)
  const playable = job.sourceKind === 'file' || job.sourceKind === 'direct' || job.sourceKind === 'drive'

  useEffect(() => {
    stopRef.current = onToggle
  }, [onToggle])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !playable) return
    if (!playing) {
      video.pause()
      return
    }
    video.currentTime = clip.start
    void video.play()
    const onTime = () => {
      if (video.currentTime >= clip.end) {
        video.pause()
        stopRef.current()
      }
    }
    video.addEventListener('timeupdate', onTime)
    return () => video.removeEventListener('timeupdate', onTime)
  }, [clip.end, clip.start, playable, playing])

  return (
    <div className="excerpt-preview">
      <button className="btn btn-ghost" type="button" onClick={onToggle}>
        {playing ? copy.previewStop : copy.previewExcerpt}
      </button>
      {playing && playable && (
        <video ref={videoRef} className="excerpt-video" src={job.sourceUrl} playsInline controls={false} />
      )}
      {playing && !playable && job.sourceKind === 'youtube' && job.youtubeId && (
        <iframe
          title={clip.title}
          src={`https://www.youtube.com/embed/${job.youtubeId}?start=${Math.floor(clip.start)}&end=${Math.ceil(clip.end)}&autoplay=1&rel=0`}
          allow="autoplay; encrypted-media"
        />
      )}
      {playing && !playable && job.sourceKind !== 'youtube' && <p className="muted">{copy.previewNeedFile}</p>}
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

function captionPhrases(words: ViralClip['captions']['words']) {
  const size = 6
  const phrases: Array<{
    from: number
    to: number
    start: number
    end: number
    text: string
    words: ViralClip['captions']['words']
  }> = []
  for (let index = 0; index < words.length; index += size) {
    const slice = words.slice(index, index + size)
    if (slice.length === 0) continue
    phrases.push({
      from: index,
      to: index + slice.length,
      start: slice[0].start,
      end: slice[slice.length - 1].end,
      text: slice.map((word) => word.text).join(' '),
      words: slice,
    })
  }
  return phrases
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
  plan,
  exporting,
  onChange,
  onEdit,
  onUnlock,
  onNeedPro,
  onDownload,
}: {
  lang: Lang
  job: RepurposeJob
  clip: ViralClip
  plan: PlanId
  exporting: boolean
  onChange: (clip: ViralClip) => void
  onEdit: () => void
  onUnlock: () => void
  onNeedPro: () => void
  onDownload: (uhd: boolean, watermark?: boolean) => void
}) {
  const copy = t(lang)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const bgRef = useRef<HTMLVideoElement | null>(null)
  const [time, setTime] = useState(clip.start)
  const [copied, setCopied] = useState(false)
  const [openScore, setOpenScore] = useState(false)
  const activeWord = clip.captions.words.find((word) => time >= word.start && time <= word.end)
  const rendered = Boolean(clip.videoUrl)
  const playable = rendered || (job.sourceKind !== 'youtube' && job.sourceKind !== 'vk')
  const previewSrc = clip.videoUrl || job.sourceUrl
  const activeInsert = clip.broll ? clip.inserts.find((insert) => Math.abs(insert.at - time) < 1.2) : null

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTime = () => {
      if (!rendered && video.currentTime >= clip.end) video.currentTime = clip.start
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
  }, [clip.end, clip.start, clip.fillMode, rendered])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const seek = () => {
      if (rendered) {
        if (video.paused) video.currentTime = 0
        return
      }
      const raw = clip.start + (clip.end - clip.start) * 0.45
      const limit = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : clip.end
      const cover = Math.min(Math.max(0, raw), Math.max(0, limit - 0.05))
      if (video.paused) video.currentTime = cover
      if (bgRef.current) bgRef.current.currentTime = cover
    }
    video.addEventListener('loadeddata', seek)
    if (video.readyState >= 2) seek()
    return () => video.removeEventListener('loadeddata', seek)
  }, [clip.end, clip.start, clip.fillMode, rendered])

  return (
    <article className={`card clip-card ${clip.duplicate ? 'duplicate' : ''}`}>
      {clip.duplicate && (
        <span className="dup-badge" title={copy.duplicateHint}>
          {copy.duplicateBadge}
        </span>
      )}
      <button
        className={`score-badge score-${clip.score >= 95 ? 'high' : clip.score >= 90 ? 'mid' : 'low'}`}
        type="button"
        onClick={() => setOpenScore((open) => !open)}
      >
        {clip.score}/100
      </button>
      {openScore && (
        <div className="score-break">
          <strong>{copy.scoreDetails}</strong>
          <span>
            {copy.scoreHook}: {clip.breakdown.hook}
          </span>
          <span>
            {copy.scoreRetention}: {clip.breakdown.retention}
          </span>
          <span>
            {copy.scoreValue}: {clip.breakdown.value}
          </span>
          <p className="muted">{clip.reason}</p>
        </div>
      )}
      <div className={`clip-stage ${clip.fillMode} ${clip.autoZoom ? 'zoom' : ''} ${clip.uniquify ? 'unique' : ''}`} data-aspect={clip.aspect}>
        {rendered ? (
          <video ref={videoRef} className="clip-fg" src={previewSrc} poster={clip.thumbnailUrl} playsInline controls />
        ) : job.sourceKind === 'youtube' && job.youtubeId ? (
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
        {clip.watermark && !rendered && <span className="watermark">{copy.guestWatermark}</span>}
        {!rendered && clip.hookTitle && time <= clip.start + 3 && <span className="hook-title">{clip.hookText}</span>}
        {!rendered && activeInsert && <span className="broll-chip">{activeInsert.label}</span>}
        {!rendered && (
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
                className={`word ${activeWord?.start === word.start || word.emphasized ? 'active' : ''}`}
                style={{
                  color:
                    activeWord?.start === word.start || word.emphasized ? clip.captions.highlight : clip.captions.color,
                }}
              >
                {word.text}{' '}
              </span>
            ))}
            {clip.captions.autoEmoji && clip.captions.emoji ? <span>{clip.captions.emoji}</span> : null}
          </div>
        )}
      </div>
      <RatioSwitch lang={lang} value={clip.aspect} onChange={(aspect) => onChange(withAspect(clip, aspect))} />
      {playable && <FillSwitch lang={lang} value={clip.fillMode} onChange={(fillMode) => onChange({ ...clip, fillMode })} />}
      <label className="switch-row">
        <span>{copy.autoZoom}</span>
        <input type="checkbox" checked={clip.autoZoom} onChange={() => onChange({ ...clip, autoZoom: !clip.autoZoom })} />
      </label>
      <label className="switch-row">
        <span>{copy.brollToggle}</span>
        <input type="checkbox" checked={clip.broll} onChange={() => onChange({ ...clip, broll: !clip.broll })} />
      </label>
      <div className="clip-meta">
        <h3>{clip.title}</h3>
        <p>{clip.reason}</p>
        <p className="timecode muted">
          {formatTimecode(clip.start)} – {formatTimecode(clip.end)}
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
            void navigator.clipboard.writeText(`${clip.title} ${clip.hashtags.join(' ')}`)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1600)
          }}
        >
          {copied ? copy.copiedTags : copy.copyTags}
        </button>
      </div>
      {clip.watermark && (
        <button className="btn btn-primary" type="button" onClick={onUnlock}>
          {copy.guestUnlock}
        </button>
      )}
      <div className="clip-actions">
        <button
          className="btn btn-ghost"
          type="button"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onEdit()
          }}
        >
          {copy.editSubtitles}
        </button>
        {clip.videoUrl ? (
          <a className="btn btn-primary" href={clip.videoUrl} download={`${clip.title || 'clip'}.mp4`} target="_blank" rel="noreferrer">
            {copy.downloadClip}
          </a>
        ) : plan === 'free' ? (
          <>
            <button className="btn btn-ghost" type="button" disabled={exporting} onClick={() => onDownload(false, true)}>
              {exporting ? copy.exporting : copy.downloadWatermark}
            </button>
            <button className="btn btn-primary" type="button" onClick={onNeedPro}>
              {copy.downloadHdTariffs}
            </button>
          </>
        ) : (
          <button className="btn btn-primary" type="button" disabled={exporting} onClick={() => onDownload(false)}>
            {exporting ? copy.exporting : copy.download1080}
          </button>
        )}
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() => {
            if (plan !== 'pro') {
              onNeedPro()
              return
            }
            onDownload(true)
          }}
        >
          {copy.download4k}
        </button>
      </div>
    </article>
  )
}

function ClipEditor({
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
  const [tab, setTab] = useState<'captions' | 'music'>('captions')
  const [text, setText] = useState(clip.captions.text)
  const [font, setFont] = useState(clip.captions.font)
  const [color, setColor] = useState(clip.captions.color)
  const [highlight, setHighlight] = useState(clip.captions.highlight)
  const [lift, setLift] = useState(clip.captions.lift)
  const [category, setCategory] = useState<MusicCategory>('lofi')
  const [playing, setPlaying] = useState<string | null>(null)

  const categoryLabel = (value: MusicCategory) => {
    if (value === 'motivation') return copy.musicMotivation
    if (value === 'drive') return copy.musicDrive
    if (value === 'soft') return copy.musicSoft
    return copy.musicLofi
  }

  return (
    <>
      <div className="editor-backdrop" onClick={onClose} />
      <aside className="editor-panel" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <h2 id="editor-title">{copy.editorClipTitle}</h2>
        <div className="tabs">
          <button className={tab === 'captions' ? 'active' : ''} type="button" onClick={() => setTab('captions')}>
            {copy.captionsTab}
          </button>
          <button className={tab === 'music' ? 'active' : ''} type="button" onClick={() => setTab('music')}>
            {copy.musicTab}
          </button>
        </div>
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
        <label className="switch-row">
          <span>{copy.autoZoom}</span>
          <input type="checkbox" checked={clip.autoZoom} onChange={() => onLiveChange({ ...clip, autoZoom: !clip.autoZoom })} />
        </label>
        <label className="switch-row">
          <span>{copy.brollToggle}</span>
          <input type="checkbox" checked={clip.broll} onChange={() => onLiveChange({ ...clip, broll: !clip.broll })} />
        </label>
        <label className="switch-row">
          <span>{copy.uniquifyToggle}</span>
          <input
            type="checkbox"
            checked={clip.uniquify}
            onChange={() => onLiveChange({ ...clip, uniquify: !clip.uniquify })}
          />
        </label>
        <label className="switch-row">
          <span>{copy.hookToggle}</span>
          <input
            type="checkbox"
            checked={clip.hookTitle}
            onChange={() => onLiveChange({ ...clip, hookTitle: !clip.hookTitle })}
          />
        </label>
        <div className="field">
          <input
            value={clip.hookText}
            onChange={(event) => onLiveChange({ ...clip, hookText: event.target.value })}
            aria-label={copy.hookToggle}
          />
        </div>
        {clip.inserts.map((insert) => (
          <div className="broll-row" key={insert.id}>
            <span>{insert.label}</span>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() =>
                onLiveChange({
                  ...clip,
                  inserts: clip.inserts.map((item) =>
                    item.id === insert.id
                      ? { ...item, label: BROLL_SWAP[(BROLL_SWAP.indexOf(item.label) + 1) % BROLL_SWAP.length] || BROLL_SWAP[0] }
                      : item,
                  ),
                })
              }
            >
              {copy.brollReplace}
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => onLiveChange({ ...clip, inserts: clip.inserts.filter((item) => item.id !== insert.id) })}
            >
              {copy.brollRemove}
            </button>
          </div>
        ))}
        {tab === 'captions' ? (
          <>
            <div className="field">
              <label htmlFor="caption-text">{copy.editorText}</label>
              <textarea id="caption-text" rows={5} value={text} onChange={(event) => setText(event.target.value)} />
            </div>
            <div className="field">
              <span className="field-label">{copy.phraseList}</span>
              {captionPhrases(clip.captions.words).map((phrase) => (
                <label className="phrase-row" key={`${phrase.start}-${phrase.end}`}>
                  <span className="mono muted">
                    {formatTimecode(phrase.start)} – {formatTimecode(phrase.end)}
                  </span>
                  <input
                    value={phrase.text}
                    onChange={(event) => {
                      const nextText = event.target.value
                      const parts = nextText.split(/\s+/).filter(Boolean)
                      const span = Math.max(0.4, phrase.end - phrase.start)
                      const replacement = (parts.length > 0 ? parts : ['']).map((part, index, list) => ({
                        text: part,
                        start: phrase.start + (span * index) / list.length,
                        end: phrase.start + (span * (index + 1)) / list.length,
                        emphasized: phrase.words[index]?.emphasized,
                      }))
                      const words = [
                        ...clip.captions.words.slice(0, phrase.from),
                        ...replacement,
                        ...clip.captions.words.slice(phrase.to),
                      ]
                      const joined = words.map((item) => item.text).join(' ')
                      setText(joined)
                      onLiveChange({ ...clip, captions: { ...clip.captions, text: joined, words } })
                    }}
                  />
                </label>
              ))}
            </div>
            <p className="muted">{copy.wordAccentHint}</p>
            <div className="word-picks">
              {clip.captions.words.map((word) => (
                <button
                  key={`${word.text}-${word.start}`}
                  className={`chip ${word.emphasized ? 'active' : ''}`}
                  type="button"
                  onClick={() =>
                    onLiveChange({
                      ...clip,
                      captions: {
                        ...clip.captions,
                        words: clip.captions.words.map((item) =>
                          item.start === word.start ? { ...item, emphasized: !item.emphasized } : item,
                        ),
                      },
                    })
                  }
                >
                  {word.text}
                </button>
              ))}
            </div>
            <label className="switch-row">
              <span>{copy.autoEmoji}</span>
              <input
                type="checkbox"
                checked={clip.captions.autoEmoji}
                onChange={() =>
                  onLiveChange({ ...clip, captions: { ...clip.captions, autoEmoji: !clip.captions.autoEmoji } })
                }
              />
            </label>
            <div className="chip-row">
              {EMOJI_CHOICES.map((emoji) => (
                <button
                  key={emoji}
                  className={`chip ${clip.captions.emoji === emoji ? 'active' : ''}`}
                  type="button"
                  onClick={() => onLiveChange({ ...clip, captions: { ...clip.captions, emoji, autoEmoji: true } })}
                >
                  {emoji}
                </button>
              ))}
              <button
                className="chip"
                type="button"
                onClick={() => onLiveChange({ ...clip, captions: { ...clip.captions, emoji: '', autoEmoji: false } })}
              >
                {copy.emojiNone}
              </button>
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
          </>
        ) : (
          <>
            <div className="chip-row">
              {MUSIC_CATEGORIES.map((item) => (
                <button key={item} className={`chip ${category === item ? 'active' : ''}`} type="button" onClick={() => setCategory(item)}>
                  {categoryLabel(item)}
                </button>
              ))}
            </div>
            {MUSIC_TRACKS.filter((track) => track.category === category).map((track) => (
              <div className="music-row" key={track.id}>
                <button
                  className={`chip ${clip.musicId === track.id ? 'active' : ''}`}
                  type="button"
                  onClick={() => onLiveChange({ ...clip, musicId: track.id })}
                >
                  {lang === 'ru' ? track.titleRu : track.titleEn}
                </button>
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => {
                    if (playing === track.id) {
                      stopMusicPreview()
                      setPlaying(null)
                      return
                    }
                    void playMusicPreview(track, clip.musicVolume)
                    setPlaying(track.id)
                  }}
                >
                  {playing === track.id ? copy.musicStop : copy.musicListen}
                </button>
              </div>
            ))}
            <div className="field">
              <label htmlFor="music-volume">{copy.musicVolume}</label>
              <input
                id="music-volume"
                type="range"
                min={0}
                max={100}
                value={Math.round(clip.musicVolume * 100)}
                onChange={(event) => {
                  const musicVolume = Number(event.target.value) / 100
                  setMusicPreviewVolume(musicVolume)
                  onLiveChange({ ...clip, musicVolume })
                }}
              />
              <p className="muted">{Math.round(clip.musicVolume * 100)}%</p>
            </div>
          </>
        )}
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => {
            const rebuilt = rebuildCaptionWords(clip, text)
            onSave({
              ...rebuilt,
              captions: {
                ...rebuilt.captions,
                font,
                color,
                highlight,
                lift,
              },
            })
          }}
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
