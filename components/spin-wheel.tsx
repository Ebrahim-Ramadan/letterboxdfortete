'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Compass, Dices, RotateCw, Shuffle, Star, Volume2, VolumeX } from 'lucide-react'
import { SheetHandle, backdropClose } from '@/components/sheet-handle'
import { playTick, playWhoosh, playWin, unlockAudio } from '@/lib/wheel-sound'
import { hapticTick, hapticWin } from '@/lib/haptics'

export type WheelMovie = { id: number; title: string; year: string; poster: string | null; rating: number }

const MAX_SLICES = 8
const SOUND_KEY = 'letterboxd-wheel-sound'
const CENTER = 150
const RADIUS = 146
const SPIN_MS = 4800
const COLORS = ['#A6B58B', '#D98F83', '#D9AC73', '#34322b']
const CONFETTI_COLORS = ['#A6B58B', '#D98F83', '#D9AC73', '#F1E9DA', '#00e054']
const poster = (path: string | null) => path ? `https://image.tmdb.org/t/p/w185${path}` : null

const polar = (angle: number, radius: number) => {
  const radians = (angle * Math.PI) / 180
  return { x: CENTER + radius * Math.sin(radians), y: CENTER - radius * Math.cos(radians) }
}

function deal<P>(pool: P[]): P[] {
  const copy = [...pool]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy.slice(0, MAX_SLICES)
}

export function SpinWheel<P extends WheelMovie>({ later, discover, onOpen, onClose }: { later: P[]; discover: P[]; onOpen: (movie: P) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'later' | 'discover'>(later.length >= 3 || discover.length < 2 ? 'later' : 'discover')
  const pool = mode === 'later' ? later : discover
  const [slices, setSlices] = useState<P[]>(() => deal(pool))
  const [rotation, setRotation] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [winner, setWinner] = useState<P | null>(null)
  const [spinCount, setSpinCount] = useState(0)
  const winnerRef = useRef<P | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const frameRef = useRef<number | null>(null)
  const discRef = useRef<HTMLDivElement>(null)
  const pointerRef = useRef<HTMLSpanElement>(null)
  const [soundOn, setSoundOn] = useState(() => {
    try { return localStorage.getItem(SOUND_KEY) !== 'off' } catch { return true }
  })
  const soundRef = useRef(soundOn)
  useEffect(() => { soundRef.current = soundOn }, [soundOn])
  const [reduced, setReduced] = useState(false)
  const poolKey = pool.map((movie) => movie.id).join(',')

  useEffect(() => {
    setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      if (frameRef.current) cancelAnimationFrame(frameRef.current)
    }
  }, [])
  // Re-deal when the source list changes (switching list, or the discover feed finishing loading).
  useEffect(() => {
    if (spinning) return
    setSlices(deal(pool))
    setWinner(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolKey])

  const duration = reduced ? 700 : SPIN_MS
  const count = slices.length
  const step = count ? 360 / count : 360

  const finish = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    if (frameRef.current) cancelAnimationFrame(frameRef.current)
    frameRef.current = null
    setSpinning(false)
    const picked = winnerRef.current
    winnerRef.current = null
    if (!picked) return
    setWinner(picked)
    setSpinCount((value) => value + 1)
    if (soundRef.current) { playWin(); hapticWin() }
  }, [])

  function spin() {
    if (spinning || count < 2) return
    const index = Math.floor(Math.random() * count)
    const jitter = (Math.random() - 0.5) * step * 0.6
    const target = (360 - ((index * step + step / 2 + jitter) % 360)) % 360
    const current = ((rotation % 360) + 360) % 360
    const delta = (target - current + 360) % 360
    winnerRef.current = slices[index]
    setWinner(null)
    setSpinning(true)
    setRotation(rotation + (reduced ? 360 : 360 * 5) + delta)
    timerRef.current = setTimeout(finish, duration + 400)
    if (soundRef.current) {
      unlockAudio()
      playWhoosh()
      if (soundRef.current) hapticTick()
    }
    trackTicks(current)
  }

  // Follow the wheel while it eases to a stop and click each time a slice passes the pointer.
  function trackTicks(startAngle: number) {
    const disc = discRef.current
    if (!disc) return
    const readAngle = () => {
      const matrix = new DOMMatrix(getComputedStyle(disc).transform)
      return ((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI + 360) % 360
    }
    let previous = startAngle
    let unwrapped = startAngle
    let slice = Math.floor(unwrapped / step)
    const frame = () => {
      const angle = readAngle()
      unwrapped += (angle - previous + 360) % 360
      previous = angle
      const crossed = Math.floor(unwrapped / step) - slice
      if (crossed > 0) {
        slice += crossed
        if (soundRef.current) { playTick(); hapticTick() }
        pointerRef.current?.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-20deg)' }, { transform: 'rotate(0deg)' }], { duration: 110, easing: 'ease-out' })
      }
      frameRef.current = requestAnimationFrame(frame)
    }
    frameRef.current = requestAnimationFrame(frame)
  }

  function toggleSound() {
    const next = !soundOn
    setSoundOn(next)
    try { localStorage.setItem(SOUND_KEY, next ? 'on' : 'off') } catch { /* private mode */ }
    if (next) { unlockAudio(); playTick(); hapticTick() }
  }

  function reshuffle() {
    if (spinning) return
    setSlices(deal(pool))
    setWinner(null)
  }

  const wedges = useMemo(() => slices.map((movie, index) => {
    const start = index * step
    const end = start + step
    const a = polar(start, RADIUS)
    const b = polar(end, RADIUS)
    const mid = start + step / 2
    const thumb = polar(mid, count > 6 ? 94 : 88)
    const size = count > 6 ? 29 : count > 3 ? 34 : 40
    let color = COLORS[index % COLORS.length]
    if (count % COLORS.length === 1 && index === count - 1) color = COLORS[2]
    return { movie, index, mid, thumb, size, color, path: `M${CENTER},${CENTER} L${a.x.toFixed(2)},${a.y.toFixed(2)} A${RADIUS},${RADIUS} 0 ${step > 180 ? 1 : 0} 1 ${b.x.toFixed(2)},${b.y.toFixed(2)} Z`, dot: polar(start, RADIUS - 5) }
  }), [slices, step, count])

  return <div className="modal-backdrop" {...backdropClose(() => onClose())}>
    <section className="wheel-modal list-picker-modal sheet" role="dialog" aria-modal="true" aria-labelledby="wheel-title">
      <SheetHandle onDismiss={onClose} />
      <h2 id="wheel-title" className="sr-only">Spin for a movie</h2>
      <div className="wheel-modes" role="group" aria-label="Pick from">
        <button className={mode === 'later' ? 'active' : ''} onClick={() => !spinning && setMode('later')} aria-pressed={mode === 'later'} aria-label={`Your Later list, ${later.length} films`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13.65 21.36A9.5 9.5 0 1 1 21.36 13.65" /><path d="M12 12 7.6 10.9M12 12l5.2-4.6" /><path d="M19 16v6M16 19h6" /></svg><span>Later</span><b>{later.length}</b></button>
        <button className={mode === 'discover' ? 'active' : ''} onClick={() => !spinning && setMode('discover')} aria-pressed={mode === 'discover'} aria-label="Discover new films"><Compass size={16} /><span>Discover</span></button>
        <button className="wheel-sound" onClick={toggleSound} aria-pressed={soundOn} aria-label={soundOn ? 'Turn wheel sound off' : 'Turn wheel sound on'}>{soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
        <button className="wheel-shuffle" onClick={reshuffle} disabled={spinning || pool.length <= MAX_SLICES} aria-label="Shuffle the wheel"><Shuffle size={16} /></button>
      </div>

      {count >= 2 ? <div className={`wheel-stage ${winner ? 'landed' : ''}`}>
        <span className="wheel-pointer" ref={pointerRef} aria-hidden="true" />
        <div className="wheel-disc" ref={discRef} style={{ transform: `rotate(${rotation}deg)`, transitionDuration: `${duration}ms` }} onTransitionEnd={(event) => { if (event.target === event.currentTarget && event.propertyName === 'transform') finish() }}>
          <svg viewBox="0 0 300 300" aria-hidden="true">
            <circle cx={CENTER} cy={CENTER} r={RADIUS + 3} fill="#14181c" />
            {wedges.map((wedge) => <g key={wedge.movie.id}>
              <path d={wedge.path} style={{ fill: wedge.color }} stroke="#171716" strokeWidth="2" />
              <g transform={`rotate(${wedge.mid} ${wedge.thumb.x} ${wedge.thumb.y})`}>
                <defs><clipPath id={`wheel-clip-${wedge.index}`}><circle cx={wedge.thumb.x} cy={wedge.thumb.y} r={wedge.size} /></clipPath></defs>
                <circle cx={wedge.thumb.x} cy={wedge.thumb.y} r={wedge.size} fill="#14181c" />
                {poster(wedge.movie.poster)
                  ? <image href={poster(wedge.movie.poster) ?? undefined} x={wedge.thumb.x - wedge.size} y={wedge.thumb.y - wedge.size * 1.5} width={wedge.size * 2} height={wedge.size * 3} preserveAspectRatio="xMidYMid slice" clipPath={`url(#wheel-clip-${wedge.index})`} />
                  : <text x={wedge.thumb.x} y={wedge.thumb.y + 7} textAnchor="middle" fontSize="20" fontWeight="700" fill="#f1f3f5">{wedge.movie.title.slice(0, 1).toUpperCase()}</text>}
                <circle cx={wedge.thumb.x} cy={wedge.thumb.y} r={wedge.size} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="2.5" />
              </g>
              <circle cx={wedge.dot.x} cy={wedge.dot.y} r="2.6" fill="rgba(255,255,255,.9)" />
            </g>)}
          </svg>
        </div>
        <button className="wheel-hub" onClick={spin} disabled={spinning} aria-label={winner ? 'Spin again' : 'Spin the wheel'}>{winner ? <RotateCw size={22} /> : <Dices size={24} />}</button>
        {winner && <span className="wheel-confetti" key={spinCount} aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <i key={index} style={{ '--angle': `${index * 20 + (index % 3) * 7}deg`, '--distance': `${86 + (index % 4) * 18}px`, '--color': CONFETTI_COLORS[index % CONFETTI_COLORS.length], animationDelay: `${(index % 5) * 30}ms` } as React.CSSProperties} />)}</span>}
      </div> : <div className="wheel-empty"><Dices size={30} /><p>{mode === 'later' ? 'Save a few films to Later, or try Discover' : 'Finding films to spin…'}</p></div>}

      <div className="wheel-result" aria-live="polite">
        {winner ? <div className="wheel-winner" key={spinCount}>
          {poster(winner.poster) ? <img src={poster(winner.poster) ?? undefined} alt="" /> : <span className="wheel-winner-fallback">{winner.title.slice(0, 1)}</span>}
          <div><strong>{winner.title}</strong><span>{winner.year || 'Year unknown'} <i>·</i> <Star size={11} fill="currentColor" /> {winner.rating.toFixed(1)}</span></div>
          <button onClick={() => onOpen(winner)} aria-label={`Open ${winner.title}`}><ArrowUpRight size={20} /></button>
        </div>
        : null}
      </div>
    </section>
  </div>
}
