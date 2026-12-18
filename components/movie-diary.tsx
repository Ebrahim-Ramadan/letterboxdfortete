'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Check, CircleCheck, Clapperboard, Clock3, ExternalLink, Film, Heart, House, ListPlus, LoaderCircle, Pencil, Plus, Search, Star, Trash2, X } from 'lucide-react'
import { AvatarCropper } from '@/components/avatar-cropper'
import { SheetHandle } from '@/components/sheet-handle'

type Movie = {
  id: number
  title: string
  year: string
  poster: string | null
  rating: number
  overview: string
  releaseDate: string
  director?: string
  status: 'watchlist' | 'watched'
  personalRating: number
  watchedAt?: string
  favorite: boolean
}
type Result = Omit<Movie, 'status' | 'personalRating' | 'watchedAt' | 'favorite'>
type Tab = 'home' | 'films' | 'watchlist' | 'lists'
type Profile = { name: string; username: string; avatar: string }
type FilmList = { id: string; name: string; movieIds: number[] }
const STORE_KEY = 'reel-diary-v1'
const PROFILE_KEY = 'reel-diary-profile-v1'
const LISTS_KEY = 'letterboxd-lists-v1'
const img = (path: string | null) => path ? `https://image.tmdb.org/t/p/w500${path}` : null
const defaultProfile: Profile = { name: 'tete', username: 'tete', avatar: '' }
const tabColors: Record<Tab, string> = { home: '#00e054', films: '#40bcf4', watchlist: '#ff8000', lists: '#a78bfa' }

export function MovieDiary() {
  const [movies, setMovies] = useState<Movie[]>([])
  const [lists, setLists] = useState<FilmList[]>([])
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
  const [toast, setToast] = useState('')
  const [listEditor, setListEditor] = useState<FilmList | null | undefined>(undefined)
  const [listName, setListName] = useState('')
  const [pickerMovie, setPickerMovie] = useState<Movie | Result | null>(null)
  const [activeListId, setActiveListId] = useState<string | null>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const avatarInput = useRef<HTMLInputElement>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchControllerRef = useRef<AbortController | null>(null)
  const searchSequenceRef = useRef(0)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    try {
      const storedMovies = localStorage.getItem(STORE_KEY)
      if (storedMovies) {
        const parsed: unknown = JSON.parse(storedMovies)
        if (Array.isArray(parsed)) setMovies(parsed.filter((item): item is Movie => item && typeof item.id === 'number' && typeof item.title === 'string' && (item.status === 'watched' || item.status === 'watchlist')))
      }
      const storedProfile = localStorage.getItem(PROFILE_KEY)
      if (storedProfile) setProfile({ ...defaultProfile, ...JSON.parse(storedProfile) })
      const storedLists = localStorage.getItem(LISTS_KEY)
      if (storedLists) {
        const parsed: unknown = JSON.parse(storedLists)
        if (Array.isArray(parsed)) setLists(parsed.filter((item): item is FilmList => item && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.movieIds)))
      }
    } catch {
      localStorage.removeItem(STORE_KEY)
      localStorage.removeItem(PROFILE_KEY)
      localStorage.removeItem(LISTS_KEY)
    }
    setReady(true)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined)
    const captureInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event) }
    const dismissSearch = (event: MouseEvent) => { if (searchRef.current && !searchRef.current.contains(event.target as Node)) setSearched(false) }
    window.addEventListener('beforeinstallprompt', captureInstall)
    document.addEventListener('mousedown', dismissSearch)
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstall)
      document.removeEventListener('mousedown', dismissSearch)
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      searchControllerRef.current?.abort()
    }
  }, [])
  useEffect(() => { if (ready) localStorage.setItem(STORE_KEY, JSON.stringify(movies)) }, [movies, ready])
  useEffect(() => { if (ready) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)) }, [profile, ready])
  useEffect(() => { if (ready) localStorage.setItem(LISTS_KEY, JSON.stringify(lists)) }, [lists, ready])

  const watched = useMemo(() => movies.filter((movie) => movie.status === 'watched'), [movies])
  const watchlist = useMemo(() => movies.filter((movie) => movie.status === 'watchlist'), [movies])
  const likes = useMemo(() => movies.filter((movie) => movie.favorite), [movies])
  const activity = useMemo(() => [...movies].sort((a, b) => (b.watchedAt ?? '').localeCompare(a.watchedAt ?? '')), [movies])
  const activeList = lists.find((list) => list.id === activeListId)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 2600)
  }, [])
  async function searchMovies(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await runMovieSearch(query)
  }
  async function runMovieSearch(term: string) {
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
      if (!response.ok) throw new Error(data.error || 'Search is temporarily unavailable.')
      if (requestId === searchSequenceRef.current) setResults(Array.isArray(data.results) ? data.results : [])
    } catch (error) {
      if (controller.signal.aborted || requestId !== searchSequenceRef.current) return
      setResults([])
      setSearchError(error instanceof Error ? error.message : 'Search is temporarily unavailable.')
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
    searchInputRef.current?.focus()
  }
  function saveMovie(movie: Movie | Result, status: Movie['status']) {
    const watchedAt = status === 'watched' ? new Date().toISOString() : undefined
    setMovies((current) => {
      const existing = current.find((item) => item.id === movie.id)
      if (existing) return current.map((item) => item.id === movie.id ? { ...item, status, watchedAt: status === 'watched' ? item.watchedAt ?? watchedAt : undefined } : item)
      return [{ ...movie, status, personalRating: 0, favorite: false, ...(watchedAt ? { watchedAt } : {}) }, ...current]
    })
    setSelected((current) => current?.id === movie.id ? { ...current, status, watchedAt } as Movie : current)
    showToast(status === 'watched' ? 'Added to your films' : 'Saved for later')
  }
  function toggleLike(movie: Movie | Result) {
    const existing = movies.find((item) => item.id === movie.id)
    if (existing?.favorite) {
      updateMovie(movie.id, { favorite: false })
      showToast('Removed from favorites')
    } else if (likes.length >= 4) {
      showToast('You can keep up to 4 favorites')
    } else if (existing) {
      updateMovie(movie.id, { favorite: true })
      showToast('Added to favorites')
    } else {
      setMovies((current) => [{ ...movie, status: 'watchlist', personalRating: 0, favorite: true }, ...current])
      setSelected({ ...movie, status: 'watchlist', personalRating: 0, favorite: true })
      showToast('Added to favorites')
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
    showToast('Rating saved')
  }
  function updateMovie(id: number, update: Partial<Movie>) {
    setMovies((current) => current.map((movie) => movie.id === id ? { ...movie, ...update } : movie))
    setSelected((current) => current?.id === id ? { ...current, ...update } : current)
  }
  function openListEditor(list?: FilmList) {
    setListName(list?.name ?? '')
    setListEditor(list ?? null)
  }
  function saveList(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = listName.trim()
    if (!name) return
    if (listEditor) {
      setLists((current) => current.map((list) => list.id === listEditor.id ? { ...list, name } : list))
      showToast('List updated')
    } else {
      const id = crypto.randomUUID()
      setLists((current) => [{ id, name, movieIds: pickerMovie ? [pickerMovie.id] : [] }, ...current])
      showToast(pickerMovie ? `Created “${name}” and added the film` : 'List created')
      if (pickerMovie) setPickerMovie(null)
    }
    setListEditor(undefined)
  }
  function deleteList(id: string) {
    setLists((current) => current.filter((list) => list.id !== id))
    if (activeListId === id) setActiveListId(null)
    setListEditor(undefined)
    showToast('List deleted')
  }
  function addToList(id: string) {
    if (!pickerMovie) return
    const list = lists.find((item) => item.id === id)
    if (!list) return
    if (list.movieIds.includes(pickerMovie.id)) {
      showToast('That film is already in this list')
    } else {
      setLists((current) => current.map((item) => item.id === id ? { ...item, movieIds: [...item.movieIds, pickerMovie.id] } : item))
      showToast(`Added to “${list.name}”`)
    }
    setPickerMovie(null)
  }
  function removeFromList(movieId: number) {
    if (!activeList) return
    setLists((current) => current.map((list) => list.id === activeList.id ? { ...list, movieIds: list.movieIds.filter((id) => id !== movieId) } : list))
    showToast('Removed from list')
  }
  async function installApp() {
    if (installPrompt) { await installPrompt.prompt(); setInstallPrompt(null) }
    else showToast('In Safari, tap Share, then “Add to Home Screen”')
  }
  function openProfileEditor() { setDraftProfile(profile); setEditProfile(true) }
  function saveProfile() {
    const clean = { ...draftProfile, name: draftProfile.name.trim() || 'tete', username: draftProfile.username.trim().replace(/^@/, '') || 'tete' }
    setProfile(clean)
    setEditProfile(false)
    showToast('Profile saved')
  }
  function chooseAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') setCropSource(reader.result) }
    reader.readAsDataURL(file)
    input.value = ''
  }
  if (!ready) return <main className="app-shell loading-mark"><Clapperboard size={20} /> loading…</main>

  const tabTitle: Record<Tab, string> = { home: 'little diary', films: 'films you watched', watchlist: 'movies for later', lists: activeList?.name ?? 'your lists' }
  const listMovies = activeList ? movies.filter((movie) => activeList.movieIds.includes(movie.id)) : []
  return <main className="app-shell">
    {searched && query.trim() && <button className="search-overlay" aria-label="Close search results" onMouseDown={(event) => event.preventDefault()} onClick={() => setSearched(false)} />}
    <div className="greeting-row">
      <div><h1>hey {profile.name}<Heart className="hello-heart" size={17} fill="currentColor" /></h1></div>
      <button className="profile-avatar" onClick={openProfileEditor} aria-label="Edit profile">{profile.avatar ? <img src={profile.avatar} alt="Profile" /> : <span>{profile.name.slice(0, 1).toUpperCase()}</span>}<i aria-hidden="true" /></button>
    </div>

    <div className="search-wrap" ref={searchRef}>
      <form className="search-form" onSubmit={searchMovies}>
        <Search size={20} aria-hidden="true" />
        <input ref={searchInputRef} value={query} onFocus={() => query.trim() && setSearched(true)} onChange={(event) => { setQuery(event.target.value); scheduleMovieSearch(event.target.value) }} placeholder="Find a movie…" aria-label="Search movies" />
        {query && <><span className="search-spinner" role="status" aria-label="Searching movies" hidden={!searching}><LoaderCircle size={16} /></span><button className="clear-search icon-button" type="button" aria-label="Clear search" onMouseDown={(event) => event.preventDefault()} onClick={clearSearch}><X size={17} /></button></>}
      </form>
      {searched && <div className="search-results" aria-live="polite" aria-busy={searching}>
        {searching ? <><div className="results-label">Looking for your movie…</div>{Array.from({ length: 5 }, (_, index) => <div className="result-skeleton" key={index}><span className="skeleton-poster" /><span className="skeleton-copy"><i /><i /></span><i className="skeleton-rating" /></div>)}</> :
          <><div className="results-label">{searchError || (results.length ? 'Search results' : 'No films found, try another title')}</div>{results.map((result) => <button className="result-row" key={result.id} onClick={() => { setSelected(result); setSearched(false) }}>
            <Poster movie={result} className="result-poster" />
            <span className="result-title"><strong>{result.title}</strong><span>{result.year || 'Year unknown'}</span></span>
            <span className="result-rating"><Star size={13} fill="currentColor" />{result.rating.toFixed(1)}</span>
            {movies.some((movie) => movie.id === result.id) ? <Check size={17} className="already-added" /> : <span className="add-result"><Plus size={15} /></span>}
          </button>)}</>}
      </div>}
    </div>

    <div className="diary-heading"><div><span className="section-kicker">{tab === 'home' ? 'YOUR MOVIE DIARY' : 'FILMS, LISTS & FAVORITES'}</span><h2>{tabTitle[tab]} <Heart className="heading-sparkle" size={14} fill="currentColor" /></h2></div><button className="icon-button tiny-action" onClick={installApp} aria-label="Install Letterboxd"><Clapperboard size={18} /></button></div>

    {tab === 'home' ? <>
      <section className="peek-section"><SectionHeading icon={<Clock3 />} title="recently added" action={() => setTab('films')} actionText="all" />{activity.length ? <div className="activity-strip">{activity.slice(0, 3).map((movie) => <button className="activity-tile" key={movie.id} onClick={() => setSelected(movie)}><Poster movie={movie} className="tile-poster" /><span><strong>{movie.status === 'watched' ? 'Watched' : 'Saved for later'}</strong><small>{movie.title}</small></span></button>)}</div> : <EmptyLine text="Your movie diary starts with one search" />}</section>
      <section className="peek-section"><SectionHeading icon={<Film />} title="the watched era" action={() => setTab('films')} actionText="all" />{watched.length ? <PosterRail movies={watched.slice(0, 8)} onSelect={setSelected} /> : <EmptyLine text="Films you watch will live here" />}</section>
      <section className="peek-section"><SectionHeading icon={<Bookmark />} title="for a future movie night" action={() => setTab('watchlist')} actionText="all" />{watchlist.length ? <PosterRail movies={watchlist.slice(0, 8)} onSelect={setSelected} /> : <EmptyLine text="Save a few movies for later" />}</section>
      <section className="peek-section"><SectionHeading icon={<Heart />} title="favorite films" action={() => setTab('films')} actionText="all" />{likes.length ? <PosterRail movies={likes.slice(0, 8)} onSelect={setSelected} /> : <EmptyLine text="Your favorite films will show up here" />}</section>
      <section className="peek-section"><SectionHeading icon={<ListPlus />} title="your lists" action={() => { setActiveListId(null); setTab('lists') }} actionText="all" />{lists.length ? <div className="home-list-chips">{lists.slice(0, 3).map((list) => <button key={list.id} onClick={() => { setActiveListId(list.id); setTab('lists') }}><span>{list.name}</span><small>{list.movieIds.length} films</small></button>)}</div> : <EmptyLine text="Make a list for your next movie-night mood" />}</section>
    </> : tab === 'lists' ? <section className="content-section">
      {activeList ? <><div className="list-detail-heading"><button className="back-button" onClick={() => setActiveListId(null)}>‹ All lists</button><button className="icon-button list-edit-button" onClick={() => openListEditor(activeList)} aria-label={`Edit ${activeList.name}`}><Pencil size={17} /></button></div>{listMovies.length ? <div className="movie-grid">{listMovies.map((movie) => <div className="list-movie-cell" key={movie.id}><MovieCard movie={movie} onClick={() => setSelected(movie)} /><button className="list-remove-button" onClick={() => removeFromList(movie.id)} aria-label={`Remove ${movie.title} from ${activeList.name}`}><X size={14} /></button></div>)}</div> : <EmptyState onSearch={() => searchInputRef.current?.focus()} />}</> :
        <><div className="lists-toolbar"><p className="section-caption">{lists.length ? `${lists.length} lists · make one for every movie mood` : 'Make a list for every kind of movie night'}</p><button className="create-list-button" onClick={() => openListEditor()}><Plus size={17} /> New list</button></div>{lists.length ? <div className="list-grid">{lists.map((list) => <article className="list-card" key={list.id}><button className="list-card-open" onClick={() => setActiveListId(list.id)}><span className="list-card-art">{list.movieIds.slice(0, 4).map((id) => { const movie = movies.find((item) => item.id === id); return movie ? <Poster key={id} movie={movie} className="list-card-poster" /> : null })}{list.movieIds.length === 0 && <Film size={25} />}</span><strong>{list.name}</strong><small>{list.movieIds.length} {list.movieIds.length === 1 ? 'film' : 'films'}</small></button><button className="list-card-edit icon-button" onClick={() => openListEditor(list)} aria-label={`Edit ${list.name}`}><Pencil size={15} /></button></article>)}</div> : <EmptyState onSearch={() => openListEditor()} />}</>}
    </section> : <section className="content-section">
      <p className="section-caption">{tab === 'films' ? `${watched.length} films logged` : `${watchlist.length} movies saved for later`}</p>
      {(tab === 'films' ? watched : watchlist).length ? <div className="movie-grid">{(tab === 'films' ? watched : watchlist).map((movie) => <MovieCard key={movie.id} movie={movie} onClick={() => setSelected(movie)} />)}</div> : <EmptyState onSearch={() => searchInputRef.current?.focus()} />}
    </section>}

    <footer className="love-note"><span className="footer-stars"><Heart size={12} fill="currentColor" /><Heart size={9} fill="currentColor" /><Heart size={12} fill="currentColor" /></span><p>to my favorite cinephile:<br />you make every movie feel like it has a little more magic.<br /><strong>love, your very lucky boyfriend</strong></p><Heart className="footer-face" size={15} fill="currentColor" /></footer>
    <nav className="bottom-nav" aria-label="Diary sections" style={{ '--active-color': tabColors[tab] } as React.CSSProperties}><span className={`nav-indicator nav-${tab}`} aria-hidden="true" />{([['home', House, 'Home'], ['films', Film, 'Films'], ['watchlist', Bookmark, 'Later'], ['lists', ListPlus, 'Lists']] as const).map(([id, Icon, label]) => <button key={id} onClick={() => { setTab(id); if (id !== 'lists') setActiveListId(null) }} className={`nav-item ${tab === id ? 'active' : ''}`} aria-label={label} aria-current={tab === id ? 'page' : undefined}><Icon size={21} /><span>{label}</span></button>)}</nav>

    {selected && <MovieModal movie={selected} movies={movies} onClose={() => setSelected(null)} onSave={saveMovie} onRate={rateMovie} onLike={toggleLike} onAddToList={(movie) => setPickerMovie(movie)} showToast={showToast} />}
    {editProfile && !cropSource && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setEditProfile(false)}><section className="profile-modal sheet" role="dialog" aria-modal="true" aria-labelledby="profile-title"><SheetHandle onDismiss={() => setEditProfile(false)} /><button className="modal-close icon-button" onClick={() => setEditProfile(false)} aria-label="Close"><X size={18} /></button><div className="profile-modal-top"><div className="profile-avatar-frame"><div className="profile-avatar large">{draftProfile.avatar ? <img src={draftProfile.avatar} alt="Profile preview" /> : <span>{draftProfile.name.slice(0, 1).toUpperCase() || 'T'}</span>}</div><button className="avatar-edit-icon" onClick={() => avatarInput.current?.click()} aria-label="Change profile picture"><Pencil size={13} /></button></div><input ref={avatarInput} type="file" accept="image/*" hidden onChange={chooseAvatar} /></div><h2 id="profile-title">your profile</h2><label className="profile-label">name<input value={draftProfile.name} maxLength={24} onChange={(event) => setDraftProfile({ ...draftProfile, name: event.target.value })} /></label><label className="profile-label">username<input value={draftProfile.username} maxLength={24} onChange={(event) => setDraftProfile({ ...draftProfile, username: event.target.value })} /></label><div className="profile-actions"><button className="save-button icon-button" onClick={saveProfile}><Check size={17} /> save</button></div></section></div>}
    {cropSource && <AvatarCropper src={cropSource} onCancel={() => setCropSource(null)} onSave={(avatar) => { setDraftProfile((current) => ({ ...current, avatar })); setCropSource(null) }} />}
    {pickerMovie && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setPickerMovie(null)}><section className="list-picker-modal sheet" role="dialog" aria-modal="true" aria-labelledby="picker-title"><SheetHandle onDismiss={() => setPickerMovie(null)} /><button className="modal-close icon-button" onClick={() => setPickerMovie(null)} aria-label="Close"><X size={18} /></button><h2 id="picker-title">Add to a list</h2><p className="picker-movie-title">{pickerMovie.title}</p>{lists.length ? <div className="list-picker-options">{lists.map((list) => <button key={list.id} onClick={() => addToList(list.id)}><span>{list.name}</span><small>{list.movieIds.length} films</small><Plus size={17} /></button>)}</div> : <p className="picker-empty">Create a list and this film will be added to it.</p>}<button className="create-list-button picker-create" onClick={() => openListEditor()}><Plus size={17} /> Create a list</button></section></div>}
    {listEditor !== undefined && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setListEditor(undefined)}><form className="list-editor-modal sheet" role="dialog" aria-modal="true" aria-labelledby="list-editor-title" onSubmit={saveList}><SheetHandle onDismiss={() => setListEditor(undefined)} /><button className="modal-close icon-button" type="button" onClick={() => setListEditor(undefined)} aria-label="Close"><X size={18} /></button><h2 id="list-editor-title">{listEditor ? 'Edit list' : 'New list'}</h2><label className="profile-label">list name<input autoFocus value={listName} maxLength={40} onChange={(event) => setListName(event.target.value)} placeholder="e.g. cozy Sunday movies" /></label><div className="profile-actions">{listEditor && <button type="button" className="delete-list-button" onClick={() => deleteList(listEditor.id)}><Trash2 size={16} /> Delete</button>}<button className="save-button icon-button" type="submit"><Check size={17} /> save</button></div></form></div>}
    {toast && <div className="toast-message" role="status"><Check size={16} />{toast}</div>}
  </main>
}

function SectionHeading({ icon, title, action, actionText }: { icon: React.ReactNode; title: string; action: () => void; actionText: string }) { return <div className="peek-heading"><h3>{icon}{title}</h3><button onClick={action} aria-label={`See all ${title}`}>{actionText}<span>›</span></button></div> }
function EmptyLine({ text }: { text: string }) { return <div className="empty-line"><Heart size={13} />{text}</div> }
function EmptyState({ onSearch }: { onSearch: () => void }) { return <div className="empty-state"><span className="empty-doodle"><Film size={22} /></span><h3>Ready for a new favorite?</h3><p>Find a film or make a list to get started.</p><button className="icon-button" onClick={onSearch}><Search size={16} /> find a movie</button></div> }
function PosterRail({ movies, onSelect }: { movies: Movie[]; onSelect: (movie: Movie) => void }) { return <div className="poster-rail">{movies.map((movie) => <button key={movie.id} className="rail-card" onClick={() => onSelect(movie)}><Poster movie={movie} className="rail-poster" /><span>{movie.title}</span></button>)}</div> }
function MovieCard({ movie, onClick }: { movie: Movie; onClick: () => void }) { return <button className="movie-card" onClick={onClick} aria-label={`${movie.title}, ${movie.status}`}><div className="poster-wrap"><Poster movie={movie} className="movie-poster" />{movie.favorite && <span className="favorite-badge"><Heart size={13} fill="currentColor" /></span>}<span className={`status-badge ${movie.status}`}>{movie.status === 'watched' ? <Check size={11} /> : <Bookmark size={11} />}</span></div><div className="movie-card-copy"><strong>{movie.title}</strong><div className="movie-card-meta"><span>{movie.year}</span>{movie.personalRating > 0 && <span className="personal-rating"><Star size={12} fill="currentColor" />{movie.personalRating}</span>}</div></div></button> }
function Poster({ movie, className }: { movie: Pick<Result, 'title' | 'poster'>; className: string }) { const source = img(movie.poster); return source ? <img className={className} src={source} alt={`${movie.title} poster`} loading="lazy" /> : <div className={`${className} poster-fallback`} aria-label={`No poster for ${movie.title}`}><Film size={23} /><span>{movie.title}</span></div> }

function MovieModal({ movie, movies, onClose, onSave, onRate, onLike, onAddToList, showToast }: { movie: Movie | Result; movies: Movie[]; onClose: () => void; onSave: (movie: Movie | Result, status: Movie['status']) => void; onRate: (movie: Movie | Result, rating: number) => void; onLike: (movie: Movie | Result) => void; onAddToList: (movie: Movie | Result) => void; showToast: (message: string) => void }) {
  const saved = movies.find((item) => item.id === movie.id)
  const [previewRating, setPreviewRating] = useState<number | null>(null)
  const [director, setDirector] = useState(movie.director ?? '')
  const activePointerRef = useRef<number | null>(null)
  const previewRatingRef = useRef<number | null>(null)
  const suppressClickRef = useRef(false)
  const currentRating = previewRating ?? saved?.personalRating ?? 0

  useEffect(() => {
    if (movie.director) { setDirector(movie.director); return }
    const controller = new AbortController()
    fetch(`/api/movies/${movie.id}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Director details unavailable')
        return response.json()
      })
      .then((data: { director?: string }) => setDirector(data.director ?? ''))
      .catch((error: unknown) => { if (!(error instanceof DOMException && error.name === 'AbortError')) showToast('Director details are unavailable right now') })
    return () => controller.abort()
  }, [movie.id, movie.director, showToast])

  function getRatingAtPoint(clientX: number) {
    const picker = document.querySelector<HTMLElement>('.star-picker')
    if (!picker) return null
    const bounds = picker.getBoundingClientRect()
    const fraction = Math.max(0, Math.min(0.999999, (clientX - bounds.left) / bounds.width))
    return Math.floor(fraction * 5) + 1
  }
  function setRatingPreview(rating: number | null) {
    previewRatingRef.current = rating
    setPreviewRating(rating)
  }
  function handleRatingPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const rating = getRatingAtPoint(event.clientX)
    if (!rating) return
    activePointerRef.current = event.pointerId
    setRatingPreview(rating)
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
  }
  function handleRatingPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (activePointerRef.current !== event.pointerId) return
    const rating = getRatingAtPoint(event.clientX)
    if (rating) setRatingPreview(rating)
  }
  function finishRatingGesture(event: React.PointerEvent<HTMLDivElement>, commit: boolean) {
    if (activePointerRef.current !== event.pointerId) return
    const rating = getRatingAtPoint(event.clientX) ?? previewRatingRef.current
    activePointerRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (commit && rating) {
      onRate(movie, rating)
      suppressClickRef.current = true
      window.setTimeout(() => { suppressClickRef.current = false }, 0)
    }
    setRatingPreview(null)
  }

  return <div className="modal-backdrop movie-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="movie-modal sheet" role="dialog" aria-modal="true" aria-labelledby="modal-title"><SheetHandle onDismiss={onClose} /><button className="modal-close icon-button" onClick={onClose} aria-label="Close movie"><X size={18} /></button><div className="modal-art"><Poster movie={movie} className="modal-poster-image" /></div><div className="modal-content"><h2 id="modal-title">{movie.title}</h2><div className="modal-meta">{movie.year || 'Year unknown'} <span>·</span><Star size={13} fill="currentColor" /> {movie.rating.toFixed(1)}{director && <><span>·</span><span className="director-name">Dir. {director}</span></>}</div><p className="modal-overview">{movie.overview || 'No synopsis available.'}</p><div className="movie-actions" aria-label="Movie actions"><button className={`letterboxd-action watch-action ${saved?.status === 'watched' ? 'selected' : ''}`} onClick={() => onSave(movie, 'watched')} aria-pressed={saved?.status === 'watched'}><Check size={25} strokeWidth={1.9} /><span>Watched</span></button><button className={`letterboxd-action like-action ${saved?.favorite ? 'selected' : ''}`} onClick={() => onLike(movie)} aria-pressed={Boolean(saved?.favorite)}><Heart size={25} strokeWidth={1.9} fill={saved?.favorite ? 'currentColor' : 'none'} /><span>Like</span></button><button className={`letterboxd-action watchlist-action ${saved?.status === 'watchlist' ? 'selected' : ''}`} onClick={() => onSave(movie, 'watchlist')} aria-pressed={saved?.status === 'watchlist'}><span className="watchlist-icon"><CircleCheck size={25} strokeWidth={1.9} /><Plus size={12} strokeWidth={2.4} /></span><span>Later</span></button><button className="letterboxd-action list-action" onClick={() => onAddToList(movie)}><ListPlus size={25} strokeWidth={1.9} /><span>Add to list</span></button></div><div className="rating-box"><div className="star-picker" role="group" aria-label={`Your rating: ${currentRating} out of five stars`} onPointerDown={handleRatingPointerDown} onPointerMove={handleRatingPointerMove} onPointerUp={(event) => finishRatingGesture(event, true)} onPointerCancel={(event) => finishRatingGesture(event, false)}>{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" data-rating={star} aria-label={`${star} stars`} aria-pressed={star === currentRating} className={star <= currentRating ? 'rated' : ''} onClick={() => { if (suppressClickRef.current) { suppressClickRef.current = false; return }; onRate(movie, star) }}><Star size={25} fill="currentColor" /></button>)}</div></div><a className="watch-now-link" href={`https://www.themoviedb.org/movie/${movie.id}/watch`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Where to watch</a></div></section></div>
}
