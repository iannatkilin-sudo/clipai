import type { MusicCategory } from './types'

export type MusicTrack = {
  id: string
  category: MusicCategory
  titleRu: string
  titleEn: string
  freq: number
}

export const MUSIC_CATEGORIES: MusicCategory[] = ['motivation', 'lofi', 'drive', 'soft']

export const MUSIC_TRACKS: MusicTrack[] = [
  { id: 'rise', category: 'motivation', titleRu: 'Подъём', titleEn: 'Rise', freq: 196 },
  { id: 'focus-drive', category: 'motivation', titleRu: 'Фокус вперёд', titleEn: 'Forward Focus', freq: 220 },
  { id: 'night-loop', category: 'lofi', titleRu: 'Ночной луп', titleEn: 'Night Loop', freq: 174 },
  { id: 'soft-keys', category: 'lofi', titleRu: 'Мягкие клавиши', titleEn: 'Soft Keys', freq: 164 },
  { id: 'pulse', category: 'drive', titleRu: 'Пульс', titleEn: 'Pulse', freq: 246 },
  { id: 'cut-beat', category: 'drive', titleRu: 'Ритм склейки', titleEn: 'Cut Beat', freq: 261 },
  { id: 'room-tone', category: 'soft', titleRu: 'Тихий фон', titleEn: 'Quiet Bed', freq: 146 },
  { id: 'warm-pad', category: 'soft', titleRu: 'Тёплый пэд', titleEn: 'Warm Pad', freq: 155 },
]

let audio: AudioContext | null = null
let nodes: OscillatorNode[] = []
let gain: GainNode | null = null

export function stopMusicPreview() {
  nodes.forEach((node) => {
    try {
      node.stop()
    } catch {
      /* already stopped */
    }
  })
  nodes = []
  gain = null
}

export async function playMusicPreview(track: MusicTrack, volume: number) {
  stopMusicPreview()
  audio = audio ?? new AudioContext()
  if (audio.state === 'suspended') await audio.resume()
  gain = audio.createGain()
  gain.gain.value = Math.max(0, Math.min(1, volume))
  gain.connect(audio.destination)
  const osc = audio.createOscillator()
  const overtone = audio.createOscillator()
  osc.type = 'sine'
  overtone.type = 'triangle'
  osc.frequency.value = track.freq
  overtone.frequency.value = track.freq * 1.5
  osc.connect(gain)
  overtone.connect(gain)
  osc.start()
  overtone.start()
  nodes = [osc, overtone]
}

export function setMusicPreviewVolume(volume: number) {
  if (gain) gain.gain.value = Math.max(0, Math.min(1, volume))
}
