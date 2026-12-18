'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Check, CircleCheck, Clapperboard, Clock3, Eye, Film, Heart, House, LoaderCircle, Pencil, Plus, Search, Star, X } from 'lucide-react'
import { AvatarCropper } from '@/components/avatar-cropper'

type Movie = {
  id: number
  title: string
  year: string
  poster: string | null
  rating: number
  overview: string
  releaseDate: string
  status: 'watchlist' | 'watched'
  personalRating: number
  watchedAt?: string
  favorite: boolean
}
type Result = Omit<Movie, 'status' | 'personalRating' | 'watchedAt' | 'favorite'>
type Tab = 'home' | 'activity' | 'films' | 'watchlist' | 'likes'
type Profile = { name: string; username: string; avatar: string }
const STORE_KEY = 'reel-diary-v1'
const PROFILE_KEY = 'reel-diary-profile-v1'
const img = (path: string | null) => path ? `https://image.tmdb.org/t/p/w500${path}` : null
const defaultProfile: Profile = { name: 'tete', username: 'tete', avatar: '' }

export function MovieDiary() {
  const [movies, setMovies] = useState<Movie[]>([])
  const [profile, setProfile] = useState<Profile>(defaultProfile)
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState<Tab>('home')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [selected, setSelected] = useState<Movie | Result | null>(null)
  const [editProfile, setEditProfile] = useState(false)
  const [draftProfile, setDraftProfile] = useState<Profile>(defaultProfile)
  const [cropSource, setCropSource] = useState<string | null>(null)
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const avatarInput = useRef<HTMLInputElement>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchControllerRef = useRef<AbortController | null>(null)
  const searchSequenceRef = useRef(0)

  useEffect(() => {
    try {
      const storedMovies = localStorage.getItem(STORE_KEY)
      if (storedMovies) {
        const parsed: unknown = JSON.parse(storedMovies)
        if (Array.isArray(parsed)) setMovies(parsed.filter((item): item is Movie => item && typeof item.id === 'number' && typeof item.title === 'string' && (item.status === 'watched' || item.status === 'watchlist')))
      }
      const storedProfile = localStorage.getItem(PROFILE_KEY)
      if (storedProfile) setProfile({ ...defaultProfile, ...JSON.parse(storedProfile) })
    } catch {
      localStorage.removeItem(STORE_KEY)
      localStorage.removeItem(PROFILE_KEY)
    }
    setReady(true)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined)
    const captureInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event) }
    window.addEventListener('beforeinstallprompt', captureInstall)
    const dismissSearch = (event: MouseEvent) => { if (searchRef.current && !searchRef.current.contains(event.target as Node)) setSearched(false) }
    document.addEventListener('mousedown', dismissSearch)
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstall)
      document.removeEventListener('mousedown', dismissSearch)
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      searchControllerRef.current?.abort()
    }
  }, [])
  useEffect(() => { if (ready) localStorage.setItem(STORE_KEY, JSON.stringify(movies)) }, [movies, ready])
  useEffect(() => { if (ready) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)) }, [profile, ready])

  const watched = useMemo(() => movies.filter((movie) => movie.status === 'watched'), [movies])
  const watchlist = useMemo(() => movies.filter((movie) => movie.status === 'watchlist'), [movies])
  const likes = useMemo(() => movies.filter((movie) => movie.favorite), [movies])
  const activity = useMemo(() => [...movies].sort((a, b) => (b.watchedAt ?? '').localeCompare(a.watchedAt ?? '')), [movies])
  const activeMovies = tab === 'films' ? watched : tab === 'watchlist' ? watchlist : tab === 'likes' ? likes : movies

  async function searchMovies(event: React.FormEvent<HTMLFormElement>) {
    const nativeEvent = event.nativeEvent as SubmitEvent & { isComposing?: boolean; keyCode?: number }
    if (nativeEvent.isComposing || nativeEvent.keyCode === 229) {
      event.preventDefault()
      return
    }
    event.preventDefault()
    await runMovieSearch(query, true)
  }
  async function runMovieSearch(term: string, showAlert = false) {
    const value = term.trim()
    if (!value) return
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    searchTimerRef.current = null
    searchControllerRef.current?.abort()
    const controller = new AbortController()
    searchControllerRef.current = controller
    const requestId = ++searchSequenceRef.current
    setSearching(true)
    setSearched(true)
    setSearchError('')
    try {
      const response = await fetch(`/api/movies?query=${encodeURIComponent(value)}`, { signal: controller.signal })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Search is taking a tiny cinema break.')
      if (requestId === searchSequenceRef.current) setResults(Array.isArray(data.results) ? data.results : [])
    } catch (error) {
      if (controller.signal.aborted || requestId !== searchSequenceRef.current) return
      const message = error instanceof Error ? error.message : 'Search is taking a tiny cinema break.'
      setResults([])
      setSearchError(message)
      if (showAlert) window.alert(message)
    } finally {
      if (requestId === searchSequenceRef.current) setSearching(false)
    }
  }
  function scheduleMovieSearch(term: string) {
    const value = term.trim()
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    searchControllerRef.current?.abort()
    searchSequenceRef.current += 1
    setResults([])
    setSearchError('')
    setSearched(Boolean(value))
    setSearching(Boolean(value))
    if (!value) return
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null
      void runMovieSearch(value)
    }, 360)
  }
  function clearSearch() {
    setQuery('')
    scheduleMovieSearch('')
  }
  function saveMovie(movie: Movie | Result, status: Movie['status']) {
    const watchedAt = status === 'watched' ? new Date().toISOString() : undefined
    setMovies((current) => {
      const existing = current.find((item) => item.id === movie.id)
      if (existing) return current.map((item) => item.id === movie.id ? { ...item, status, watchedAt } : item)
      return [{ ...movie, status, personalRating: 0, favorite: false, ...(watchedAt ? { watchedAt } : {}) }, ...current]
    })
    setSelected({ ...movie, status, personalRating: 0, favorite: false, ...(watchedAt ? { watchedAt } : {}) })
    setSearched(false)
  }
  function toggleLike(movie: Movie | Result) {
    const existing = movies.find((item) => item.id === movie.id)
    if (existing) updateMovie(movie.id, { favorite: !existing.favorite })
    else {
      setMovies((current) => [{ ...movie, status: 'watchlist', personalRating: 0, favorite: true }, ...current])
      setSelected({ ...movie, status: 'watchlist', personalRating: 0, favorite: true })
    }
  }
  function rateMovie(movie: Movie | Result, personalRating: number) {
    const watchedAt = movies.find((item) => item.id === movie.id)?.watchedAt ?? new Date().toISOString()
    setMovies((current) => {
      const existing = current.find((item) => item.id === movie.id)
      if (existing) return current.map((item) => item.id === movie.id ? { ...item, status: 'watched', personalRating, watchedAt: item.watchedAt ?? watchedAt } : item)
      return [{ ...movie, status: 'watched' as const, personalRating, favorite: false, watchedAt }, ...current]
    })
    setSelected((current) => current?.id === movie.id ? { ...current, status: 'watched', personalRating, watchedAt } as Movie : current)
  }
  function updateMovie(id: number, update: Partial<Movie>) {
    setMovies((current) => current.map((movie) => movie.id === id ? { ...movie, ...update } : movie))
    setSelected((current) => current?.id === id ? { ...current, ...update } : current)
  }
  async function installApp() {
    if (installPrompt) { await installPrompt.prompt(); setInstallPrompt(null) }
    else window.alert('In Safari: tap Share, then “Add to Home Screen” to keep your diary close.')
  }
  function openProfileEditor() { setDraftProfile(profile); setEditProfile(true) }
  function saveProfile() { const clean = { ...draftProfile, name: draftProfile.name.trim() || 'tete', username: draftProfile.username.trim().replace(/^@/, '') || 'tete' }; setProfile(clean); setEditProfile(false) }
  function chooseAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setCropSource(reader.result)
    }
    reader.readAsDataURL(file)
    input.value = ''
  }
  if (!ready) return <main className="app-shell loading-mark"><Clapperboard size={20} /> loading your little cinema…</main>

  const tabTitle: Record<Tab, string> = { home: 'little diary', activity: 'recent feelings', films: 'films you watched', watchlist: 'movies for later', likes: 'the ones you love' }
  return <main className="app-shell">
    <div className="greeting-row">
      <div><p className="tiny-note">your own tiny cinema</p><h1>hey, {profile.name}<Heart className="hello-heart" size={17} fill="currentColor" /></h1></div>
      <button className="profile-avatar" onClick={openProfileEditor} aria-label="Edit profile">{profile.avatar ? <img src={profile.avatar} alt="Profile" /> : <span>{profile.name.slice(0, 1).toUpperCase()}</span>}<i><Pencil size={11} /></i></button>
    </div>

    <div className="search-wrap" ref={searchRef}>
      <form className="search-form" onSubmit={searchMovies}>
        <Search size={19} aria-hidden="true" />
        <input value={query} onFocus={() => results.length > 0 && setSearched(true)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) event.preventDefault() }} onChange={(event) => { setQuery(event.target.value); scheduleMovieSearch(event.target.value) }} placeholder="find a movie…" aria-label="Search movies" />
        {query && (searching ? <span className="clear-search search-spinner" role="status" aria-label="Searching movies"><LoaderCircle size={16} /></span> : <button className="clear-search icon-button" type="button" aria-label="Clear search" onClick={clearSearch}><X size={16} /></button>)}
        <button className="search-submit icon-button" type="submit" disabled={searching || !query.trim()} aria-label="Search"><Search size={17} /></button>
      </form>
      {searched && <div className="search-results" aria-live="polite" aria-busy={searching}>
        <div className="results-label">{searching ? 'looking through the movie-verse…' : searchError || (results.length ? 'omg found these' : 'no films found, try another title')}</div>
        {!searching && results.map((result) => <button className="result-row" key={result.id} onClick={() => { setSelected(result); setSearched(false) }}>
          <Poster movie={result} className="result-poster" />
          <span className="result-title"><strong>{result.title}</strong><span>{result.year || 'year unknown'}</span></span>
          <span className="result-rating"><Star size={13} fill="currentColor" />{result.rating.toFixed(1)}</span>
          {movies.some((movie) => movie.id === result.id) ? <Check size={16} className="already-added" /> : <span className="add-result"><Plus size={15} /></span>}
        </button>)}
      </div>}
    </div>

    <div className="diary-heading"><div><span className="section-kicker">{tab === 'home' ? 'A SOFT PLACE TO LAND' : 'YOUR MOVIE CORNER'}</span><h2>{tabTitle[tab]} <Heart className="heading-sparkle" size={14} fill="currentColor" /></h2></div><button className="icon-button tiny-action" onClick={installApp} aria-label="Install diary"><Clapperboard size={17} /></button></div>

    {tab === 'home' ? <>
      <section className="peek-section"><SectionHeading icon={<Clock3 />} title="little moments" action={() => setTab('activity')} actionText="all" />{activity.length ? <div className="activity-strip">{activity.slice(0, 3).map((movie) => <button className="activity-tile" key={movie.id} onClick={() => setSelected(movie)}><Poster movie={movie} className="tile-poster" /><span><strong>{movie.status === 'watched' ? 'watched' : 'saving for later'}</strong><small>{movie.title}</small></span></button>)}</div> : <EmptyLine text="your cinematic lore starts with one search" />}</section>
      <section className="peek-section"><SectionHeading icon={<Film />} title="the watched era" action={() => setTab('films')} actionText="all" />{watched.length ? <PosterRail movies={watched.slice(0, 8)} onSelect={setSelected} /> : <EmptyLine text="films you watched will live here" />}</section>
      <section className="peek-section"><SectionHeading icon={<Bookmark />} title="for a future movie night" action={() => setTab('watchlist')} actionText="all" />{watchlist.length ? <PosterRail movies={watchlist.slice(0, 8)} onSelect={setSelected} /> : <EmptyLine text="a tiny list of movies for later" />}</section>
      <section className="peek-section"><SectionHeading icon={<Heart />} title="soulmate films" action={() => setTab('likes')} actionText="all" />{likes.length ? <PosterRail movies={likes.slice(0, 8)} onSelect={setSelected} /> : <EmptyLine text="the ones that got a little heart" />}</section>
    </> : tab === 'activity' ? <section className="content-section"><p className="section-caption">your latest film feelings, in order</p>{activity.length ? <div className="activity-list">{activity.map((movie) => <button key={movie.id} className="activity-item" onClick={() => setSelected(movie)}><Poster movie={movie} className="activity-poster" /><span className="activity-copy"><strong>{movie.status === 'watched' ? 'watched' : 'added to your watchlist'}</strong><span>{movie.title} <small>· {movie.year}</small></span></span><span className="activity-mark">{movie.favorite ? <Heart size={15} fill="currentColor" /> : movie.status === 'watched' ? <Check size={15} /> : <Bookmark size={15} />}</span></button>)}</div> : <EmptyState onSearch={() => document.querySelector<HTMLInputElement>('.search-form input')?.focus()} />}</section>
    : <section className="content-section"><p className="section-caption">{tab === 'films' ? `${watched.length} films logged · each one a little memory` : tab === 'watchlist' ? `${watchlist.length} future movie nights, secured` : `${likes.length} instant soulmates`}</p>{activeMovies.length ? <div className="movie-grid">{activeMovies.map((movie) => <MovieCard key={movie.id} movie={movie} onClick={() => setSelected(movie)} />)}</div> : <EmptyState onSearch={() => document.querySelector<HTMLInputElement>('.search-form input')?.focus()} />}</section>}

    <footer className="love-note"><span className="footer-stars"><Heart size={12} fill="currentColor" /><Heart size={9} fill="currentColor" /><Heart size={12} fill="currentColor" /></span><p>to my favorite cinephile:<br />you make every movie feel like it has a little more magic.<br /><strong>love, your very lucky boyfriend</strong></p><Heart className="footer-face" size={15} fill="currentColor" /></footer>
    <nav className="bottom-nav" aria-label="Diary sections">{([['home', House, 'home'], ['activity', Clock3, 'activity'], ['films', Film, 'films'], ['watchlist', Bookmark, 'later'], ['likes', Heart, 'likes']] as const).map(([id, Icon, label]) => <button key={id} onClick={() => setTab(id)} className={`nav-item ${tab === id ? 'active' : ''}`} aria-label={label} aria-current={tab === id ? 'page' : undefined}><Icon size={20} fill={id === 'likes' && tab === id ? 'currentColor' : 'none'} /><span>{label}</span></button>)}</nav>

    {selected && <MovieModal movie={selected} movies={movies} onClose={() => setSelected(null)} onSave={saveMovie} onRate={rateMovie} onLike={toggleLike} onRemove={(id) => { setMovies((current) => current.filter((movie) => movie.id !== id)); setSelected(null) }} />}
    {editProfile && !cropSource && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setEditProfile(false)}><section className="profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title"><button className="modal-close icon-button" onClick={() => setEditProfile(false)} aria-label="Close"><X size={18} /></button><div className="profile-modal-top"><div className="profile-avatar-frame"><div className="profile-avatar large">{draftProfile.avatar ? <img src={draftProfile.avatar} alt="Profile preview" /> : <span>{draftProfile.name.slice(0, 1).toUpperCase() || 'T'}</span>}</div><button className="avatar-edit-icon" onClick={() => avatarInput.current?.click()} aria-label="Change profile picture"><Pencil size={13} /></button></div><input ref={avatarInput} type="file" accept="image/*" hidden onChange={chooseAvatar} /></div><span className="section-kicker">A LITTLE ABOUT YOU</span><h2 id="profile-title">your corner of the cinema</h2><label className="profile-label">name<input value={draftProfile.name} maxLength={24} onChange={(event) => setDraftProfile({ ...draftProfile, name: event.target.value })} /></label><label className="profile-label">username<input value={draftProfile.username} maxLength={24} onChange={(event) => setDraftProfile({ ...draftProfile, username: event.target.value })} /></label><div className="profile-actions"><button className="save-button icon-button" onClick={saveProfile}><Check size={17} /> save</button></div></section></div>}
    {cropSource && <AvatarCropper src={cropSource} onCancel={() => setCropSource(null)} onSave={(avatar) => { setDraftProfile((current) => ({ ...current, avatar })); setCropSource(null) }} />}
  </main>
}

function SectionHeading({ icon, title, action, actionText }: { icon: React.ReactNode; title: string; action: () => void; actionText: string }) { return <div className="peek-heading"><h3>{icon}{title}</h3><button onClick={action} aria-label={`See all ${title}`}>{actionText}<span>›</span></button></div> }
function EmptyLine({ text }: { text: string }) { return <div className="empty-line"><Heart size={13} />{text}</div> }
function EmptyState({ onSearch }: { onSearch: () => void }) { return <div className="empty-state"><span className="empty-doodle"><Film size={22} /></span><h3>it&apos;s giving blank canvas</h3><p>search a movie and start your little film lore</p><button className="icon-button" onClick={onSearch}><Search size={16} /> find a movie</button></div> }
function PosterRail({ movies, onSelect }: { movies: Movie[]; onSelect: (movie: Movie) => void }) { return <div className="poster-rail">{movies.map((movie) => <button key={movie.id} className="rail-card" onClick={() => onSelect(movie)}><Poster movie={movie} className="rail-poster" /><span>{movie.title}</span></button>)}</div> }
function MovieCard({ movie, onClick }: { movie: Movie; onClick: () => void }) { return <button className="movie-card" onClick={onClick} aria-label={`${movie.title}, ${movie.status}`}><div className="poster-wrap"><Poster movie={movie} className="movie-poster" />{movie.favorite && <span className="favorite-badge"><Heart size={13} fill="currentColor" /></span>}<span className={`status-badge ${movie.status}`}>{movie.status === 'watched' ? <Check size={11} /> : <Bookmark size={11} />}</span></div><div className="movie-card-copy"><strong>{movie.title}</strong><div className="movie-card-meta"><span>{movie.year}</span>{movie.personalRating > 0 && <span className="personal-rating"><Star size={12} fill="currentColor" />{movie.personalRating}</span>}</div></div></button> }
function Poster({ movie, className }: { movie: Pick<Result, 'title' | 'poster'>; className: string }) { const source = img(movie.poster); return source ? <img className={className} src={source} alt={`${movie.title} poster`} loading="lazy" /> : <div className={`${className} poster-fallback`} aria-label={`No poster for ${movie.title}`}><Film size={23} /><span>{movie.title}</span></div> }
function MovieModal({ movie, movies, onClose, onSave, onRate, onLike, onRemove }: { movie: Movie | Result; movies: Movie[]; onClose: () => void; onSave: (movie: Movie | Result, status: Movie['status']) => void; onRate: (movie: Movie | Result, rating: number) => void; onLike: (movie: Movie | Result) => void; onRemove: (id: number) => void }) {
  const saved = movies.find((item) => item.id === movie.id)
  const [previewRating, setPreviewRating] = useState<number | null>(null)
  const activePointerRef = useRef<number | null>(null)
  const previewRatingRef = useRef<number | null>(null)
  const currentRating = previewRating ?? saved?.personalRating ?? 0

  function getRatingAtPoint(clientX: number, clientY: number) {
    const button = document.elementFromPoint(clientX, clientY)?.closest<HTMLButtonElement>('.star-picker [data-rating]')
    const rating = Number(button?.dataset.rating)
    return Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null
  }

  function setRatingPreview(rating: number | null) {
    previewRatingRef.current = rating
    setPreviewRating(rating)
  }

  function handleRatingPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const rating = getRatingAtPoint(event.clientX, event.clientY)
    if (!rating) return
    activePointerRef.current = event.pointerId
    setRatingPreview(rating)
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  function handleRatingPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (activePointerRef.current !== event.pointerId) return
    const rating = getRatingAtPoint(event.clientX, event.clientY)
    if (rating) setRatingPreview(rating)
  }

  function finishRatingGesture(event: React.PointerEvent<HTMLDivElement>, commit: boolean) {
    if (activePointerRef.current !== event.pointerId) return
    const rating = getRatingAtPoint(event.clientX, event.clientY) ?? previewRatingRef.current
    activePointerRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (commit && rating) onRate(movie, rating)
    setRatingPreview(null)
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="movie-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close icon-button" onClick={onClose} aria-label="Close movie"><X size={18} /></button><div className="modal-art"><Poster movie={movie} className="modal-poster-image" /></div><div className="modal-content"><span className="section-kicker">A LITTLE MOVIE MOMENT</span><h2 id="modal-title">{movie.title}</h2><div className="modal-meta">{movie.year || 'year unknown'} <span>·</span><Star size={13} fill="currentColor" /> {movie.rating.toFixed(1)} TMDB</div><p className="modal-overview">{movie.overview || 'No synopsis, just vibes.'}</p><div className="movie-actions" aria-label="Movie actions"><button className={`letterboxd-action watch-action ${saved?.status === 'watched' ? 'selected' : ''}`} onClick={() => onSave(movie, 'watched')} aria-pressed={saved?.status === 'watched'}><Eye size={23} strokeWidth={1.6} /><span>Watch</span></button><button className={`letterboxd-action like-action ${saved?.favorite ? 'selected' : ''}`} onClick={() => onLike(movie)} aria-pressed={Boolean(saved?.favorite)}><Heart size={23} strokeWidth={1.6} fill={saved?.favorite ? 'currentColor' : 'none'} /><span>Like</span></button><button className={`letterboxd-action watchlist-action ${saved?.status === 'watchlist' ? 'selected' : ''}`} onClick={() => onSave(movie, 'watchlist')} aria-pressed={saved?.status === 'watchlist'}><span className="watchlist-icon"><CircleCheck size={23} strokeWidth={1.6} /><Plus size={12} strokeWidth={2.4} /></span><span>Watchlist</span></button></div><div className="rating-box"><span>rate this little masterpiece</span><div className="star-picker" role="group" aria-label={`Your rating: ${currentRating} out of five stars`} onPointerDown={handleRatingPointerDown} onPointerMove={handleRatingPointerMove} onPointerUp={(event) => finishRatingGesture(event, true)} onPointerCancel={(event) => finishRatingGesture(event, false)}>{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" data-rating={star} aria-label={`${star} stars`} aria-pressed={star === currentRating} className={star <= currentRating ? 'rated' : ''} onClick={() => onRate(movie, star)}><Star size={23} fill="currentColor" /></button>)}</div></div>{saved && <button className="remove-action" onClick={() => onRemove(movie.id)}><X size={13} /> remove from diary</button>}</div></section></div>
}
