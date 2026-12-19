// Small synthesized sound effects for the spin wheel (Web Audio, no audio files to download).
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext }

let context: AudioContext | null = null

function getContext() {
  if (typeof window === 'undefined') return null
  const Context = window.AudioContext ?? (window as AudioWindow).webkitAudioContext
  if (!Context) return null
  context ??= new Context()
  if (context.state === 'suspended') void context.resume()
  return context
}

// Call from a tap so iOS lets the audio start.
export function unlockAudio() {
  getContext()
}

// The "click" of the pointer flicking past a slice.
export function playTick(strength = 1) {
  const audio = getContext()
  if (!audio) return
  const now = audio.currentTime
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.type = 'triangle'
  oscillator.frequency.setValueAtTime(1500 + Math.random() * 140, now)
  oscillator.frequency.exponentialRampToValueAtTime(680, now + 0.035)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.17 * strength, now + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start(now)
  oscillator.stop(now + 0.06)
}

// A quick rising swoosh as the wheel is kicked off.
export function playWhoosh() {
  const audio = getContext()
  if (!audio) return
  const now = audio.currentTime
  const length = Math.floor(audio.sampleRate * 0.45)
  const buffer = audio.createBuffer(1, length, audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1
  const source = audio.createBufferSource()
  source.buffer = buffer
  const filter = audio.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 1.4
  filter.frequency.setValueAtTime(260, now)
  filter.frequency.exponentialRampToValueAtTime(2400, now + 0.4)
  const gain = audio.createGain()
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.22, now + 0.12)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44)
  source.connect(filter).connect(gain).connect(audio.destination)
  source.start(now)
}

// A bright little fanfare for the winning film.
export function playWin() {
  const audio = getContext()
  if (!audio) return
  const start = audio.currentTime + 0.02
  const notes: [number, number, number][] = [[523.25, 0, 0.32], [659.25, 0.09, 0.32], [783.99, 0.18, 0.32], [1046.5, 0.27, 0.7], [1568, 0.4, 0.5]]
  for (const [frequency, offset, length] of notes) {
    const time = start + offset
    for (const type of ['triangle', 'sine'] as const) {
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(frequency, time)
      gain.gain.setValueAtTime(0.0001, time)
      gain.gain.exponentialRampToValueAtTime(type === 'triangle' ? 0.13 : 0.08, time + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, time + length)
      oscillator.connect(gain).connect(audio.destination)
      oscillator.start(time)
      oscillator.stop(time + length + 0.05)
    }
  }
}
