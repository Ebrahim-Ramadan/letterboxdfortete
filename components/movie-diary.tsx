'use client'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Check, Clapperboard, Dices, Eye, Film, Heart, House, ListPlus, LoaderCircle, Pencil, Play, Plus, Search, Star, Trash2, X } from 'lucide-react'
import { AvatarCropper } from '@/components/avatar-cropper'
import { SheetHandle, backdropClose } from '@/components/sheet-handle'
import { SpinWheel } from '@/components/spin-wheel'

type Movie = {
  id: number
  title: string
  year: string
  poster: string | null
  backdrop?: string | null
  rating: number
  overview: string
  releaseDate: string
  director?: string
  status: 'watchlist' | 'watched' | 'none'
  personalRating: number
  watchedAt?: string
  favorite: boolean
  pinned?: boolean
}
type Result = Omit<Movie, 'status' | 'personalRating' | 'watchedAt' | 'favorite'>
type Tab = 'home' | 'films' | 'watchlist' | 'lists'
type Profile = { name: string; username: string; avatar: string }
type FilmList = { id: string; name: string; movieIds: number[] }
type GenreFeed = { id: number; name: string; movies: Result[] }
const STORE_KEY = 'reel-diary-v1'
const PROFILE_KEY = 'reel-diary-profile-v1'
const LISTS_KEY = 'letterboxd-lists-v1'
const DISCOVERY_KEY = 'letterboxd-discovery-v1'
const localDay = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
function readDiscoveryCache(): { day: string; genres: GenreFeed[] } | null {
  try {
    const raw = localStorage.getItem(DISCOVERY_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const { day, genres } = parsed as { day?: unknown; genres?: unknown }
    if (typeof day !== 'string' || !Array.isArray(genres)) return null
    return { day, genres: genres.filter((feed): feed is GenreFeed => Boolean(feed) && typeof feed.id === 'number' && typeof feed.name === 'string' && Array.isArray(feed.movies)) }
  } catch {
    return null
  }
}
function writeDiscoveryCache(genres: GenreFeed[]) {
  try {
    // Synopses are clamped to a couple of lines in the sheet, so keep the cached copy small.
    const slim = genres.map((feed) => ({ ...feed, movies: feed.movies.map((movie) => ({ ...movie, overview: movie.overview.slice(0, 500) })) }))
    localStorage.setItem(DISCOVERY_KEY, JSON.stringify({ day: localDay(), genres: slim }))
  } catch {
    // Storage full or unavailable: the feed simply loads from the network next time.
  }
}
const img = (path: string | null, size = 'w500') => path ? `https://image.tmdb.org/t/p/${size}${path}` : null
const defaultProfile: Profile = { name: 'tete', username: 'tete', avatar: '/tete-avatar.png' }

export function MovieDiary() {
  const [movies, setMovies] = useState<Movie[]>([])
  const [lists, setLists] = useState<FilmList[]>([])
  const [profile, setProfile] = useState<Profile>(defaultProfile)
  const [discovery, setDiscovery] = useState<GenreFeed[]>([])
  const [discovering, setDiscovering] = useState(false)
  const [discoveryError, setDiscoveryError] = useState('')
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState<Tab>('home')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [selected, setSelected] = useState<Movie | Result | null>(null)
  const [editProfile, setEditProfile] = useState(false)
  const [draftProfile, setDraftProfile] = useState<Profile>(defaultProfile)
  const [cropSource, setCropSource] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [listEditor, setListEditor] = useState<FilmList | null | undefined>(undefined)
  const [listName, setListName] = useState('')
  const [pickerMovie, setPickerMovie] = useState<Movie | Result | null>(null)
  const [wheelOpen, setWheelOpen] = useState(false)
  const [favPickerOpen, setFavPickerOpen] = useState(false)
  const [activeListId, setActiveListId] = useState<string | null>(null)
  const searchRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const avatarInput = useRef<HTMLInputElement>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchControllerRef = useRef<AbortController | null>(null)
  const searchSequenceRef = useRef(0)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hasModal = Boolean(selected || editProfile || cropSource || pickerMovie || wheelOpen || listEditor !== undefined)

  useEffect(() => {
    try {
      const storedMovies = localStorage.getItem(STORE_KEY)
      if (storedMovies) {
        const parsed: unknown = JSON.parse(storedMovies)
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((item): item is Movie => item && typeof item.id === 'number' && typeof item.title === 'string' && (item.status === 'watched' || item.status === 'watchlist' || item.status === 'none'))
          // Likes used to double as the 4 profile favorites; keep those as the starting favorites.
          if (!valid.some((item) => 'pinned' in item)) { let n = 0; for (const item of valid) item.pinned = Boolean(item.favorite) && n++ < 4 }
          setMovies(valid)
        }
      }
      const storedProfile = localStorage.getItem(PROFILE_KEY)
      if (storedProfile) {
        const parsedProfile = { ...defaultProfile, ...JSON.parse(storedProfile) }
        setProfile({ ...parsedProfile, avatar: parsedProfile.avatar || defaultProfile.avatar })
      }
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
    const dismissSearch = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearched(false)
        setSearchFocused(false)
        searchInputRef.current?.blur()
      }
    }
    document.addEventListener('mousedown', dismissSearch)
    return () => {
      document.removeEventListener('mousedown', dismissSearch)
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      searchControllerRef.current?.abort()
    }
  }, [])
  useEffect(() => { if (ready) localStorage.setItem(STORE_KEY, JSON.stringify(movies)) }, [movies, ready])
  useEffect(() => { if (ready) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)) }, [profile, ready])
  useEffect(() => { if (ready) localStorage.setItem(LISTS_KEY, JSON.stringify(lists)) }, [lists, ready])
  useEffect(() => {
    if (!hasModal) return
    const previousOverflow = document.body.style.overflow
    const previousOverscroll = document.body.style.overscrollBehavior
    document.body.style.overflow = 'hidden'
    document.body.style.overscrollBehavior = 'none'
    return () => {
      document.body.style.overflow = previousOverflow
      document.body.style.overscrollBehavior = previousOverscroll
    }
  }, [hasModal])
  useEffect(() => {
    if (!ready) return
    // Home feeds are cached on the device for the day: today's copy shows instantly with no
    // request, and yesterday's copy shows while today's loads quietly in the background.
    const cached = readDiscoveryCache()
    const hasCached = Boolean(cached?.genres.length)
    if (cached && hasCached) setDiscovery(cached.genres)
    if (cached && hasCached && cached.day === localDay()) return
    const controller = new AbortController()
    setDiscovering(!hasCached)
    fetch('/api/movies/discover', { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Movie discovery is temporarily unavailable.')
        const genres: GenreFeed[] = Array.isArray(data.genres) ? data.genres : []
        if (!genres.length && hasCached) return
        setDiscovery(genres)
        setDiscoveryError('')
        writeDiscoveryCache(genres)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (hasCached) return
        setDiscoveryError(error instanceof Error ? error.message : 'Movie discovery is temporarily unavailable.')
      })
      .finally(() => { if (!controller.signal.aborted) setDiscovering(false) })
    return () => controller.abort()
  }, [ready])

  const watched = useMemo(() => movies.filter((movie) => movie.status === 'watched'), [movies])
  const watchlist = useMemo(() => movies.filter((movie) => movie.status === 'watchlist'), [movies])
  const likes = useMemo(() => movies.filter((movie) => movie.favorite), [movies])
  const pinnedFilms = useMemo(() => movies.filter((movie) => movie.favorite && movie.pinned).slice(0, 4), [movies])
  const activeList = lists.find((list) => list.id === activeListId)
  const wheelDiscover = useMemo(() => {
    const seen = new Set<number>()
    const pool: Result[] = []
    for (const feed of discovery) {
      for (const movie of feed.movies) {
        if (seen.has(movie.id) || movies.some((item) => item.id === movie.id && item.status === 'watched')) continue
        seen.add(movie.id)
        pool.push(movie)
      }
    }
    return pool
  }, [discovery, movies])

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
    showToast(status === 'watched' ? 'Added to your films' : status === 'watchlist' ? 'Saved for later' : 'Removed from your films')
  }
  function toggleWatched(movie: Movie | Result) {
    const saved = movies.find((item) => item.id === movie.id)
    if (saved?.status === 'watched') {
      const retain = saved.favorite || lists.some((list) => list.movieIds.includes(movie.id))
      if (retain) {
        const updated = { ...saved, status: 'none' as const, watchedAt: undefined, personalRating: 0 }
        setMovies((current) => current.map((item) => item.id === movie.id ? updated : item))
        setSelected(updated)
      } else {
        setMovies((current) => current.filter((item) => item.id !== movie.id))
        setSelected(movie)
      }
      showToast('Removed from Films')
      return
    }
    saveMovie(movie, 'watched')
  }
  function toggleWatchlist(movie: Movie | Result) {
    const saved = movies.find((item) => item.id === movie.id)
    if (saved?.status === 'watchlist') {
      const retain = saved.favorite || saved.personalRating > 0 || lists.some((list) => list.movieIds.includes(movie.id))
      if (retain) {
        const updated = { ...saved, status: 'none' as const, watchedAt: undefined }
        setMovies((current) => current.map((item) => item.id === movie.id ? updated : item))
        setSelected(updated)
      } else {
        setMovies((current) => current.filter((item) => item.id !== movie.id))
        setSelected(movie)
      }
      showToast('Removed from Later')
      return
    }
    saveMovie(movie, 'watchlist')
  }
  function toggleLike(movie: Movie | Result) {
    const existing = movies.find((item) => item.id === movie.id)
    if (existing?.favorite) {
      updateMovie(movie.id, { favorite: false, pinned: false })
      showToast('Removed from likes')
    } else if (existing) {
      updateMovie(movie.id, { favorite: true })
      showToast('Liked')
    } else {
      setMovies((current) => [{ ...movie, status: 'watchlist', personalRating: 0, favorite: true }, ...current])
      setSelected({ ...movie, status: 'watchlist', personalRating: 0, favorite: true })
      showToast('Liked')
    }
  }
  function togglePinned(movie: Movie) {
    if (movie.pinned) updateMovie(movie.id, { pinned: false })
    else if (pinnedFilms.length >= 4) showToast('Pick up to 4 favorites')
    else updateMovie(movie.id, { pinned: true })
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
  function toggleMovieInList(id: string) {
    if (!pickerMovie) return
    const list = lists.find((item) => item.id === id)
    if (!list) return
    if (list.movieIds.includes(pickerMovie.id)) {
      setLists((current) => current.map((item) => item.id === id ? { ...item, movieIds: item.movieIds.filter((movieId) => movieId !== pickerMovie.id) } : item))
      showToast(`Removed from “${list.name}”`)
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
  const featured = useMemo(() => {
    const pool: Result[] = []
    for (const feed of discovery) for (const m of feed.movies) if (m.backdrop && m.overview && !pool.some((x) => x.id === m.id)) pool.push(m)
    if (!pool.length) return null
    const d = new Date()
    return pool[(d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate()) % pool.length]
  }, [discovery])
  if (!ready) return   <main className="app-shell loading-mark"><Clapperboard size={20} /></main>

  const listMovies = activeList ? movies.filter((movie) => activeList.movieIds.includes(movie.id)) : []
  return <main className="app-shell">
    <div className="app-content" inert={hasModal}>
    {searchFocused && <button className="search-overlay" aria-label="Close search" onMouseDown={(event) => event.preventDefault()} onClick={() => { setSearched(false); setSearchFocused(false); searchInputRef.current?.blur() }} />}
    <div className="greeting-row">
      <div><h1>hey {profile.name} <span className="hello-heart" aria-hidden="true">♡</span></h1></div>
      <div className="greeting-actions">
      <button className="wheel-button" onClick={() => setWheelOpen(true)} aria-label="Spin for a movie to watch"><Dices size={20} /></button>
      <button className="profile-avatar" onClick={openProfileEditor} aria-label="Edit profile">{profile.avatar ? <img src={profile.avatar} alt="Profile" /> : <span>{profile.name.slice(0, 1).toUpperCase()}</span>}<i aria-hidden="true" /></button>
      </div>
    </div>

    <div className={`search-wrap ${searchFocused ? 'search-active' : ''}`} ref={searchRef}>
      <form className="search-form" onSubmit={searchMovies}>
        <Search size={20} aria-hidden="true" />
        <input ref={searchInputRef} value={query} onFocus={() => { setSearchFocused(true); if (query.trim()) setSearched(true) }} onChange={(event) => { setQuery(event.target.value); scheduleMovieSearch(event.target.value) }} placeholder="Find a movie…" aria-label="Search movies" />
        {query && <><span className="search-spinner" role="status" aria-label="Searching movies" hidden={!searching}><LoaderCircle size={16} /></span><button className="clear-search icon-button" type="button" aria-label="Clear search" onMouseDown={(event) => event.preventDefault()} onClick={clearSearch}><X size={17} /></button></>}
      </form>
      {searched && <div className="search-results" aria-live="polite" aria-busy={searching}>
        {searching ? <>{Array.from({ length: 5 }, (_, index) => <div className="result-skeleton" key={index}><span className="skeleton-poster" /><span className="skeleton-copy"><i /><i /></span><i className="skeleton-rating" /></div>)}</> :
          <>{(searchError || !results.length) && <div className="results-label">{searchError || 'No films found'}</div>}{results.map((result) => <button className="result-row" key={result.id} onClick={() => { setSelected(result); setSearched(false); setSearchFocused(false); searchInputRef.current?.blur() }}>
            <Poster movie={result} className="result-poster" />
            <span className="result-title"><strong>{result.title}</strong><span>{result.year || 'Year unknown'}</span></span>
            <span className="result-rating"><Star size={13} fill="currentColor" />{result.rating.toFixed(1)}</span>
            {movies.some((movie) => movie.id === result.id) ? <Check size={17} className="already-added" /> : <span className="add-result"><Plus size={15} /></span>}
          </button>)}</>}
      </div>}
    </div>

    {tab === 'home' ? <>
      {!discovering && featured && <button className="featured-film" onClick={() => setSelected(featured)} aria-label={`Tonight's film: ${featured.title}`}><img className="featured-backdrop" src={img(featured.backdrop ?? null, 'w780') ?? undefined} alt="" /><span className="featured-shade" aria-hidden="true" /><span className="featured-copy"><strong>{featured.title}</strong><em>{featured.year}</em></span></button>}
      {discovering ? <DiscoverySkeleton /> : discovery.length ? discovery.map((genre, index) => { const t = editorial(genre); return <Fragment key={genre.id}><section className={`peek-section ${index % 4 === 1 ? 'shelf-large' : ''} ${index === 1 ? 'shelf-ranked' : ''}`}><SectionHeading title={t.title} /><PosterRail movies={genre.movies} onSelect={setSelected} ranked={index === 1} /></section></Fragment> }) : discoveryError ? <p className="discovery-error" role="status">{discoveryError}</p> : null}
    </> : tab === 'lists' ? <section className="content-section">
      {activeList ? <><div className="list-detail-heading"><button className="back-button" onClick={() => setActiveListId(null)}>‹ All lists</button><button className="icon-button list-edit-button" onClick={() => openListEditor(activeList)} aria-label={`Edit ${activeList.name}`}><Pencil size={17} /></button></div><div className="list-detail-cover"><h2>{activeList.name}</h2></div>{listMovies.length ? <div className="movie-grid">{listMovies.map((movie) => <div className="list-movie-cell" key={movie.id}><MovieCard movie={movie} onClick={() => setSelected(movie)} /><button className="list-remove-button" onClick={() => removeFromList(movie.id)} aria-label={`Remove ${movie.title} from ${activeList.name}`}><X size={14} /></button></div>)}</div> : <EmptyState title="an empty collection" note="add films from any movie sheet" />}</> :
        <><div className="lists-toolbar"><span /><button className="create-list-button icon-only-button" onClick={() => openListEditor()} aria-label="Create list"><Plus size={20} /></button></div>{lists.length ? <div className="list-grid">{lists.map((list) => <article className="list-card" key={list.id}><button className="list-card-open" onClick={() => setActiveListId(list.id)}><span className="list-card-art">{list.movieIds.slice(0, 4).map((id) => { const movie = movies.find((item) => item.id === id); return movie ? <Poster key={id} movie={movie} className="list-card-poster" /> : null })}{list.movieIds.length === 0 && <Film size={25} />}</span><strong>{list.name}</strong></button><button className="list-card-edit icon-button" onClick={() => openListEditor(list)} aria-label={`Edit ${list.name}`}><Pencil size={15} /></button></article>)}</div> : <EmptyState title="no lists yet" note="start a little collection" />}</>}
    </section> : <section className="content-section">
      {(tab === 'films' ? watched : watchlist).length ? <div className="movie-grid">{(tab === 'films' ? watched : watchlist).map((movie) => <MovieCard key={movie.id} movie={movie} onClick={() => setSelected(movie)} />)}</div> : tab === 'films' ? <EmptyState title="no films logged yet" note="the first one is always the best" /> : <EmptyState title="nothing saved for later" note="one more for the watchlist" />}
    </section>}

    <nav className="bottom-nav" aria-label="Diary sections"><span className={`nav-indicator nav-${tab}`} aria-hidden="true" />{([['home', House, 'Home'], ['films', Film, 'Films'], ['watchlist', Bookmark, 'Later'], ['lists', ListPlus, 'Lists']] as const).map(([id, Icon, label]) => <button key={id} data-tab={id} onClick={() => { setTab(id); if (id !== 'lists') setActiveListId(null) }} className={`nav-item ${tab === id ? 'active' : ''}`} aria-label={label} aria-current={tab === id ? 'page' : undefined}><Icon size={21} />{(id === 'films' ? watched.length : id === 'watchlist' ? watchlist.length : 0) > 0 && <b className="nav-badge" key={id === 'films' ? watched.length : watchlist.length} aria-label={`${id === 'films' ? watched.length : watchlist.length} films`}>{(id === 'films' ? watched.length : watchlist.length) > 99 ? '99+' : id === 'films' ? watched.length : watchlist.length}</b>}<span>{label}</span></button>)}</nav>

    </div>

    {selected && <MovieModal key={selected.id} movie={selected} movies={movies} lists={lists} onClose={() => setSelected(null)} onToggleWatched={toggleWatched} onToggleWatchlist={toggleWatchlist} onRate={rateMovie} onLike={toggleLike} onAddToList={(movie) => setPickerMovie(movie)} showToast={showToast} />}
    {editProfile && !cropSource && <div className="modal-backdrop" {...backdropClose(() => setEditProfile(false))}><section className="profile-modal sheet" role="dialog" aria-modal="true" aria-labelledby="profile-title"><SheetHandle onDismiss={() => setEditProfile(false)} /><div className="profile-modal-top"><div className="profile-avatar-frame"><div className="profile-avatar large">{draftProfile.avatar ? <img src={draftProfile.avatar} alt="Profile preview" /> : <span>{draftProfile.name.slice(0, 1).toUpperCase() || 'T'}</span>}</div><button className="avatar-edit-icon" onClick={() => avatarInput.current?.click()} aria-label="Change profile picture"><Pencil size={13} /></button></div><input ref={avatarInput} type="file" accept="image/*" hidden onChange={chooseAvatar} /></div><h2 id="profile-title" className="sr-only">your little corner</h2><div className="profile-stats"><div><b>{watched.length}</b><span>watched</span></div><div><b>{watchlist.length}</b><span>later</span></div><div><b>{lists.length}</b><span>lists</span></div></div><div className="profile-favs"><div className="profile-fav-row">{Array.from({ length: 4 }, (_, i) => <button key={i} type="button" className={pinnedFilms[i] ? 'fav-slot' : 'fav-slot fav-empty'} onClick={() => setFavPickerOpen(true)} aria-label={pinnedFilms[i] ? `Favorite: ${pinnedFilms[i].title}. Change favorites` : 'Choose a favorite'}>{pinnedFilms[i] ? <Poster movie={pinnedFilms[i]} className="fav-poster" /> : <Plus size={16} />}</button>)}</div></div><label className="profile-label">name<input value={draftProfile.name} maxLength={24} onChange={(event) => setDraftProfile({ ...draftProfile, name: event.target.value })} /></label><label className="profile-label">username<input value={draftProfile.username} maxLength={24} onChange={(event) => setDraftProfile({ ...draftProfile, username: event.target.value })} /></label><div className="profile-actions">    <button className="save-button icon-button" onClick={saveProfile} aria-label="Save profile"><Check size={17} /></button></div></section></div>}
    {favPickerOpen && <div className="modal-backdrop fav-backdrop" {...backdropClose(() => setFavPickerOpen(false))}><section className="list-picker-modal fav-picker sheet" role="dialog" aria-modal="true" aria-label="Choose favorites"><SheetHandle onDismiss={() => setFavPickerOpen(false)} />{likes.length ? <div className="movie-grid fav-grid">{likes.map((movie) => <button key={movie.id} type="button" className={`movie-card fav-choice ${movie.pinned ? 'picked' : ''}`} onClick={() => togglePinned(movie)} aria-pressed={Boolean(movie.pinned)} aria-label={movie.title}><div className="poster-wrap"><Poster movie={movie} className="movie-poster" />{movie.pinned && <span className="status-badge picked-badge"><Check size={12} /></span>}</div><div className="movie-card-copy"><strong>{movie.title}</strong></div></button>)}</div> : <EmptyState title="like a film first" note="" />}</section></div>}
    {cropSource && <AvatarCropper src={cropSource} onCancel={() => setCropSource(null)} onSave={(avatar) => { setDraftProfile((current) => ({ ...current, avatar })); setCropSource(null) }} />}
    {pickerMovie && <div className="modal-backdrop" {...backdropClose(() => setPickerMovie(null))}><section className="list-picker-modal sheet" role="dialog" aria-modal="true" aria-labelledby="picker-title"><SheetHandle onDismiss={() => setPickerMovie(null)} /><h2 id="picker-title">Lists</h2><p className="picker-movie-title">{pickerMovie.title}</p>{lists.length ? <div className="list-picker-options">{lists.map((list) => { const inList = list.movieIds.includes(pickerMovie.id); return <button key={list.id} onClick={() => toggleMovieInList(list.id)}><span>{list.name}</span><small>{list.movieIds.length}</small>{inList ? <Check size={18} /> : <Plus size={17} />}</button> })}</div> : <p className="picker-empty">No lists yet</p>}<button className="create-list-button picker-create icon-only-button" aria-label="Create list" onClick={() => openListEditor()}><Plus size={20} /></button></section></div>}
    {listEditor !== undefined && <div className="modal-backdrop" {...backdropClose(() => setListEditor(undefined))}><form className="list-editor-modal sheet" role="dialog" aria-modal="true" aria-labelledby="list-editor-title" onSubmit={saveList}><SheetHandle onDismiss={() => setListEditor(undefined)} /><h2 id="list-editor-title">{listEditor ? 'Edit list' : 'New list'}</h2><label className="profile-label">list name<input autoFocus value={listName} maxLength={40} onChange={(event) => setListName(event.target.value)} placeholder="e.g. cozy Sunday movies" /></label><div className="profile-actions">{listEditor && <button type="button" className="delete-list-button" onClick={() => deleteList(listEditor.id)} aria-label="Delete list"><Trash2 size={17} /></button>}<button className="save-button icon-button" type="submit" aria-label="Save list"><Check size={17} /></button></div></form></div>}
    {wheelOpen && <SpinWheel later={watchlist} discover={wheelDiscover} onClose={() => setWheelOpen(false)} onOpen={(movie) => { setWheelOpen(false); setSelected(movie) }} />}
    {toast && <div className="toast-message" role="status"><Check size={16} />{toast}</div>}
  </main>
}

// Letterboxd-style watchlist glyph: a clock whose ring opens at the bottom right for the plus badge.
function WatchlistClock({ size = 25, strokeWidth = 1.9 }: { size?: number; strokeWidth?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13.65 21.36A9.5 9.5 0 1 1 21.36 13.65" /><path d="M12 12 7.6 10.9M12 12l5.2-4.6" /><circle cx="12" cy="12" r=".9" fill="currentColor" stroke="none" /></svg>
}
const EDITORIAL: Record<string, [string, string]> = {
  Popular: ['popular this week', 'everyone is watching'], 'Top Rated': ['highly rated cinema', 'the all-time greats'],
  Drama: ['films that stay with you', 'drama'], Romance: ['a little bit of romance', 'romance'], Fantasy: ['beautifully strange movies', 'fantasy'],
  Mystery: ['beautifully strange movies', 'mystery'], 'Science Fiction': ['beautifully strange movies', 'science fiction'], Animation: ['soft and animated', 'animation'],
  Comedy: ['for a good laugh', 'comedy'], Family: ['a cozy afternoon', 'family'], Documentary: ['true stories, quietly told', 'documentary'],
  Horror: ['lights off, blanket on', 'horror'], Thriller: ['edge of the sofa', 'thriller'], Crime: ['after dark', 'crime'], Adventure: ['somewhere far away', 'adventure'],
  Action: ['big and loud', 'action'], Western: ['dust and long roads', 'western'],
}
const NOTES = ['', 'some films just feel like home.', '', '', 'tonight feels like a movie night.', '', '', '', 'saved for a rainy day.']
function editorial(genre: GenreFeed) {
  if (EDITORIAL[genre.name]) return { title: EDITORIAL[genre.name][0], kicker: EDITORIAL[genre.name][1] }
  if (/Movies$/.test(genre.name)) return { title: 'fresh this year', kicker: genre.name.replace(' Movies', '') }
  return { title: genre.name.toLowerCase(), kicker: '' }
}
function SectionHeading({ title, kicker }: { title: string; kicker?: string }) { return <div className="peek-heading"><h3>{title}</h3>{kicker && <small>{kicker}</small>}</div> }
function DiscoverySkeleton() { return <div className="discovery-skeletons">{['Popular', 'Top Rated', `${new Date().getFullYear()} Movies`, 'Action', 'Comedy', 'Drama'].map((genre) => <section className="peek-section" key={genre}><div className="peek-heading"><h3>{genre}</h3></div><div className="discovery-poster-row">{Array.from({ length: 5 }, (_, index) => <span className="discovery-poster-skeleton" key={index} />)}</div></section>)}</div> }
function EmptyState({ title = 'nothing here just yet', note = 'your next favorite is waiting' }: { title?: string; note?: string }) { return <div className="empty-state" aria-label="Nothing here yet"><span className="empty-doodle"><Film size={27} strokeWidth={1.5} /></span><strong>{title}</strong></div> }
function PosterRail({ movies, onSelect, ranked }: { movies: (Movie | Result)[]; onSelect: (movie: Movie | Result) => void; ranked?: boolean }) { return <div className="poster-rail">{movies.map((movie, index) => <button key={movie.id} className="rail-card" onClick={() => onSelect(movie)} aria-label={movie.title}>{ranked && index < 10 && <i className="rail-rank" aria-hidden="true">{index + 1}</i>}<Poster movie={movie} className="rail-poster" /><span>{movie.title}</span></button>)}</div> }
function MovieCard({ movie, onClick }: { movie: Movie; onClick: () => void }) { return <button className="movie-card" onClick={onClick} aria-label={`${movie.title}, ${movie.status}`}><div className="poster-wrap"><Poster movie={movie} className="movie-poster" />{movie.favorite && <span className="favorite-badge"><Heart size={13} fill="currentColor" /></span>}<span className={`status-badge ${movie.status}`}>{movie.status === 'watched' ? <Eye size={13} strokeWidth={2} /> : <span className="watchlist-icon mini"><WatchlistClock size={13} strokeWidth={2} /><Plus size={7} strokeWidth={3} /></span>}</span></div><div className="movie-card-copy"><strong>{movie.title}</strong></div></button> }
function Poster({ movie, className }: { movie: Pick<Result, 'title' | 'poster'>; className: string }) { const source = img(movie.poster); return source ? <img className={className} src={source} alt={`${movie.title} poster`} loading="lazy" /> : <div className={`${className} poster-fallback`} aria-label={`No poster for ${movie.title}`}><Film size={23} /><span>{movie.title}</span></div> }

function MovieModal({ movie, movies, lists, onClose, onToggleWatched, onToggleWatchlist, onRate, onLike, onAddToList, showToast }: { movie: Movie | Result; movies: Movie[]; lists: FilmList[]; onClose: () => void; onToggleWatched: (movie: Movie | Result) => void; onToggleWatchlist: (movie: Movie | Result) => void; onRate: (movie: Movie | Result, rating: number) => void; onLike: (movie: Movie | Result) => void; onAddToList: (movie: Movie | Result) => void; showToast: (message: string) => void }) {
  const saved = movies.find((item) => item.id === movie.id)
  const movieLists = lists.filter((list) => list.movieIds.includes(movie.id))
  const listLabel = movieLists.length ? movieLists.map((list) => list.name).join(', ') : 'Add to list'
  const [previewRating, setPreviewRating] = useState<number | null>(null)
  const [details, setDetails] = useState({ director: movie.director ?? '', poster: movie.poster, backdrop: movie.backdrop })
  const activePointerRef = useRef<number | null>(null)
  const previewRatingRef = useRef<number | null>(null)
  const suppressClickRef = useRef(false)
  const currentRating = previewRating ?? saved?.personalRating ?? 0

  useEffect(() => {
    if (movie.director && movie.backdrop) {
      setDetails({ director: movie.director, poster: movie.poster, backdrop: movie.backdrop })
      return
    }
    const controller = new AbortController()
    fetch(`/api/movies/${movie.id}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Director details unavailable')
        return response.json()
      })
      .then((data: { director?: string; poster?: string | null; backdrop?: string | null }) => setDetails((current) => ({
        director: current.director || data.director || '',
        poster: current.poster ?? data.poster ?? null,
        backdrop: current.backdrop ?? data.backdrop ?? null,
      })))
      .catch((error: unknown) => { if (!(error instanceof DOMException && error.name === 'AbortError')) showToast('Director details are unavailable right now') })
    return () => controller.abort()
  }, [movie.id, movie.director, movie.poster, movie.backdrop, showToast])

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

  return <div className="modal-backdrop movie-backdrop" {...backdropClose(() => onClose())}><section className="movie-modal sheet" role="dialog" aria-modal="true" aria-labelledby="modal-title"><SheetHandle onDismiss={onClose} /><div className="modal-art"><Poster movie={{ ...movie, poster: details.backdrop || details.poster || movie.poster }} className="modal-poster-image" /></div><div className="modal-content"><div className="modal-identification"><Poster movie={{ ...movie, poster: details.poster || movie.poster }} className="modal-side-poster" /><div className="modal-title-block"><h2 id="modal-title">{movie.title}</h2><div className="modal-meta-row"><div className="modal-meta">{movie.year || 'Year unknown'} <span>·</span><Star size={13} fill="currentColor" /> <span className="tmdb-rating">{movie.rating.toFixed(1)}</span>{details.director && <><span>·</span><span className="director-name">Dir. {details.director}</span></>}</div><a className="watch-now-link" href={`https://www.themoviedb.org/movie/${movie.id}/watch`} target="_blank" rel="noreferrer" aria-label="Find legal streaming options"><Play size={17} fill="currentColor" /></a></div></div></div><p className="modal-overview">{movie.overview || 'No synopsis available.'}</p><div className="movie-actions" aria-label="Movie actions"><button className={`letterboxd-action watch-action ${saved?.status === 'watched' ? 'selected' : ''}`} onClick={() => onToggleWatched(movie)} aria-pressed={saved?.status === 'watched'} aria-label={saved?.status === 'watched' ? 'Unmark as watched' : 'Mark as watched'}><Eye size={25} strokeWidth={1.9} /><span>Watched</span></button><button className={`letterboxd-action like-action ${saved?.favorite ? 'selected' : ''}`} onClick={() => onLike(movie)} aria-pressed={Boolean(saved?.favorite)} aria-label="Toggle favorite"><Heart size={25} strokeWidth={1.9} fill={saved?.favorite ? 'currentColor' : 'none'} /><span>Like</span></button><button className={`letterboxd-action watchlist-action ${saved?.status === 'watchlist' ? 'selected' : ''}`} onClick={() => onToggleWatchlist(movie)} aria-pressed={saved?.status === 'watchlist'} aria-label={saved?.status === 'watchlist' ? 'Remove from Later' : 'Save to Later'}><span className="watchlist-icon"><WatchlistClock size={25} strokeWidth={1.9} /><Plus size={12} strokeWidth={2.4} /></span><span>Later</span></button><button className="letterboxd-action list-action" onClick={() => onAddToList(movie)} aria-label={movieLists.length ? `Lists: ${listLabel}` : 'Add to list'}><ListPlus size={25} strokeWidth={1.9} /><span className="list-action-label">{movieLists.length ? listLabel : null}</span></button></div><div className="rating-box"><div className="star-picker" role="group" aria-label={`Your rating: ${currentRating} out of five stars`} onPointerDown={handleRatingPointerDown} onPointerMove={handleRatingPointerMove} onPointerUp={(event) => finishRatingGesture(event, true)} onPointerCancel={(event) => finishRatingGesture(event, false)}>{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" data-rating={star} aria-label={`${star} stars`} aria-pressed={star === currentRating} className={star <= currentRating ? 'rated' : ''} onClick={() => { if (suppressClickRef.current) { suppressClickRef.current = false; return }; onRate(movie, star) }}><Star size={25} fill="currentColor" /></button>)}</div></div></div></section></div>
}
