'use client'

import { useEffect, useMemo, useState } from 'react'
import { Bookmark, Check, ChevronDown, Clapperboard, Film, Heart, Plus, Search, Sparkles, Star, X } from 'lucide-react'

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
type Filter = 'all' | 'watchlist' | 'watched' | 'favorites'
const STORE_KEY = 'reel-diary-v1'
const img = (path: string | null) => path ? `https://image.tmdb.org/t/p/w500${path}` : null

export function MovieDiary() {
  const [movies, setMovies] = useState<Movie[]>([])
  const [ready, setReady] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [selected, setSelected] = useState<Movie | Result | null>(null)
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  const [sort, setSort] = useState<'recent' | 'rating'>('recent')

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORE_KEY)
      if (stored) {
        const parsed: unknown = JSON.parse(stored)
        if (Array.isArray(parsed)) setMovies(parsed.filter((item): item is Movie => item && typeof item.id === 'number' && typeof item.title === 'string' && (item.status === 'watched' || item.status === 'watchlist')))
      }
    } catch {
      localStorage.removeItem(STORE_KEY)
    }
    setReady(true)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined)
    const captureInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    window.addEventListener('beforeinstallprompt', captureInstall)
    return () => window.removeEventListener('beforeinstallprompt', captureInstall)
  }, [])

  useEffect(() => {
    if (ready) localStorage.setItem(STORE_KEY, JSON.stringify(movies))
  }, [movies, ready])

  const visibleMovies = useMemo(() => {
    const filtered = movies.filter((movie) => filter === 'all' || (filter === 'favorites' ? movie.favorite : movie.status === filter))
    return filtered.sort((a, b) => sort === 'rating' ? b.personalRating - a.personalRating : (b.watchedAt ?? '').localeCompare(a.watchedAt ?? ''))
  }, [movies, filter, sort])
  const watchedCount = movies.filter((movie) => movie.status === 'watched').length
  const avgRating = movies.filter((movie) => movie.personalRating > 0)
  const average = avgRating.length ? (avgRating.reduce((sum, movie) => sum + movie.personalRating, 0) / avgRating.length).toFixed(1) : '—'

  async function searchMovies(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = query.trim()
    if (!value) return
    setSearching(true)
    setSearched(true)
    try {
      const response = await fetch(`/api/movies?query=${encodeURIComponent(value)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Search is temporarily unavailable')
      setResults(data.results)
    } catch (error) {
      setResults([])
      alert(error instanceof Error ? error.message : 'Search is temporarily unavailable')
    } finally {
      setSearching(false)
    }
  }

  function saveMovie(movie: Movie | Result, status: Movie['status'] = 'watchlist') {
    setMovies((current) => {
      const exists = current.find((item) => item.id === movie.id)
      if (exists) return current.map((item) => item.id === movie.id ? { ...item, status, watchedAt: status === 'watched' ? new Date().toISOString() : undefined } : item)
      return [{ ...movie, status, personalRating: 0, favorite: false, ...(status === 'watched' ? { watchedAt: new Date().toISOString() } : {}) }, ...current]
    })
    setSelected(null)
  }

  function updateMovie(id: number, update: Partial<Movie>) {
    setMovies((current) => current.map((movie) => movie.id === id ? { ...movie, ...update } : movie))
    setSelected((current) => current?.id === id ? { ...current, ...update } : current)
  }

  async function installApp() {
    if (!installPrompt) {
      setShowInstallHelp(true)
      return
    }
    await installPrompt.prompt()
    setInstallPrompt(null)
  }

  if (!ready) return <main className="app-shell"><div className="loading-mark"><Clapperboard /> REEL</div></main>

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="#home" aria-label="Reel home"><span className="brand-mark"><Clapperboard size={22} /></span><span>reel<span className="wordmark-dot">.</span></span></a>
        <nav className="top-nav" aria-label="Main navigation">
          <a href="#collection" className="nav-link active">My films</a>
          <button className="nav-link install-link" onClick={installApp}><Plus size={15} /> Install app</button>
        </nav>
        <button className="avatar" aria-label="Your personal diary">M</button>
      </header>

      <section className="intro" id="home">
        <div className="intro-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> YOUR PRIVATE FILM JOURNAL</p>
          <h1>A life in <em>pictures.</em></h1>
          <p className="intro-subtitle">Every film you&apos;ve seen, every film you want to see.<br className="desktop-break" /> A little corner of cinema that&apos;s just yours.</p>
        </div>
        <div className="stats-row" aria-label="Your movie diary stats">
          <div className="stat"><span className="stat-number">{movies.length}</span><span className="stat-label">IN YOUR DIARY</span></div>
          <div className="stat-divider" />
          <div className="stat"><span className="stat-number">{watchedCount}</span><span className="stat-label">WATCHED</span></div>
          <div className="stat-divider" />
          <div className="stat"><span className="stat-number">{average}<Star size={15} fill="currentColor" /></span><span className="stat-label">YOUR AVERAGE</span></div>
        </div>
      </section>

      <section className="search-panel" aria-label="Find a movie">
        <div className="search-heading"><div><span className="section-kicker">THE MOVIE INDEX</span><h2>Find your next film</h2></div><span className="search-note"><Sparkles size={14} /> Powered by TMDB</span></div>
        <form className="search-form" onSubmit={searchMovies}>
          <Search size={19} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by title, director, or year..." aria-label="Search for a movie" />
          <button type="submit" disabled={searching || !query.trim()}>{searching ? 'Searching…' : 'Search films'}<span aria-hidden="true">↗</span></button>
        </form>
        {searched && <div className="search-results" aria-live="polite">
          <div className="results-label">{searching ? 'LOOKING THROUGH THE ARCHIVE…' : `${results.length} ${results.length === 1 ? 'FILM' : 'FILMS'} FOUND`}</div>
          {!searching && results.length === 0 && <p className="no-results">No films found. Try another title.</p>}
          {results.map((result) => <button className="result-row" key={result.id} onClick={() => setSelected(result)}>
            <Poster movie={result} className="result-poster" />
            <span className="result-title"><strong>{result.title}</strong><span>{result.year || 'Release date unknown'}</span></span>
            <span className="result-rating"><Star size={14} fill="currentColor" /> {result.rating.toFixed(1)}</span>
            {movies.some((movie) => movie.id === result.id) ? <span className="added-mark"><Check size={16} /> In your diary</span> : <span className="add-result"><Plus size={17} /></span>}
          </button>)}
        </div>}
      </section>

      <section className="collection" id="collection">
        <div className="collection-heading"><div><span className="section-kicker">THE COLLECTION</span><h2>Your films <span className="collection-count">{movies.length}</span></h2></div>
          <label className="sort-control"><span className="sr-only">Sort your collection</span><select value={sort} onChange={(event) => setSort(event.target.value as 'recent' | 'rating')}><option value="recent">Recently added</option><option value="rating">Your rating</option></select><ChevronDown size={15} /></label>
        </div>
        <div className="filter-row" role="group" aria-label="Filter collection">
          {([['all', 'Everything'], ['watched', 'Watched'], ['watchlist', 'Watchlist'], ['favorites', 'Favorites']] as [Filter, string][]).map(([value, label]) => <button key={value} className={`filter-chip ${filter === value ? 'selected' : ''}`} onClick={() => setFilter(value)}>{label}{value === 'all' && <span>{movies.length}</span>}</button>)}
        </div>
        {visibleMovies.length ? <div className="movie-grid">{visibleMovies.map((movie) => <button className="movie-card" key={movie.id} onClick={() => setSelected(movie)} aria-label={`${movie.title}, ${movie.status === 'watched' ? 'watched' : 'watchlist'}`}>
          <div className="poster-wrap"><Poster movie={movie} className="movie-poster" />{movie.favorite && <span className="favorite-badge"><Heart size={13} fill="currentColor" /></span>}<span className={`status-badge ${movie.status}`}>{movie.status === 'watched' ? <><Check size={12} /> WATCHED</> : <><Bookmark size={12} /> WATCHLIST</>}</span></div>
          <div className="movie-card-copy"><div className="movie-card-top"><h3>{movie.title}</h3><span>{movie.year}</span></div><div className="movie-card-meta">{movie.personalRating ? <span className="personal-rating"><Star size={13} fill="currentColor" /> {movie.personalRating}/5</span> : <span className="unrated">NOT RATED YET</span>}<span className="tmdb-rating"><Star size={12} fill="currentColor" /> {movie.rating.toFixed(1)}</span></div></div>
        </button>)}</div> : <div className="empty-state"><div className="empty-icon"><Film size={27} /></div><h3>{filter === 'all' ? 'Your story starts here.' : `No ${filter === 'favorites' ? 'favorites' : filter === 'watched' ? 'watched films' : 'films on your watchlist'} yet.`}</h3><p>{filter === 'all' ? 'Search for a film above and start keeping track of the ones that stay with you.' : 'Add a film from search to see it here.'}</p>{filter !== 'all' && <button onClick={() => setFilter('all')}>Browse your whole diary</button>}</div>}
      </section>

      <footer className="footer"><span>Made for one. Made for the love of movies.</span><a className="tmdb-credit" href="https://www.themoviedb.org/about/logos-attribution" target="_blank" rel="noreferrer"><img src="https://cdn.jsdelivr.net/gh/glincker/thesvg@main/public/icons/the-movie-database/default.svg" alt="The Movie Database" />This product uses the TMDB API but is not endorsed or certified by TMDB.</a><span>YOUR DIARY LIVES ON THIS DEVICE <span className="privacy-dot" /></span></footer>

      {selected && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}><section className="movie-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={() => setSelected(null)} aria-label="Close movie details"><X size={19} /></button><div className="modal-poster"><Poster movie={selected} className="modal-poster-image" /></div><div className="modal-content"><span className="section-kicker">FILM DETAILS</span><h2 id="modal-title">{selected.title}</h2><div className="modal-meta">{selected.year || 'Release date unknown'} <span>·</span> <Star size={14} fill="currentColor" /> {selected.rating.toFixed(1)} TMDB</div><p className="modal-overview">{selected.overview || 'No synopsis available.'}</p>
        {movies.some((movie) => movie.id === selected.id) ? <>
          <div className="personal-stars-label">YOUR RATING</div><div className="star-picker" role="group" aria-label="Your rating, out of five stars">{[1, 2, 3, 4, 5].map((star) => <button key={star} aria-label={`${star} stars`} className={star <= (movies.find((movie) => movie.id === selected.id)?.personalRating ?? 0) ? 'rated' : ''} onClick={() => updateMovie(selected.id, { personalRating: star })}><Star size={25} fill="currentColor" /></button>)}</div>
          <div className="modal-actions"><button className="primary-action" onClick={() => { const item = movies.find((movie) => movie.id === selected.id)!; updateMovie(selected.id, { status: item.status === 'watched' ? 'watchlist' : 'watched', watchedAt: item.status === 'watched' ? undefined : new Date().toISOString() }) }}>{movies.find((movie) => movie.id === selected.id)?.status === 'watched' ? <><Bookmark size={16} /> Move to watchlist</> : <><Check size={16} /> Mark as watched</>}</button><button className={`favorite-action ${movies.find((movie) => movie.id === selected.id)?.favorite ? 'is-favorite' : ''}`} onClick={() => updateMovie(selected.id, { favorite: !movies.find((movie) => movie.id === selected.id)?.favorite })} aria-label="Toggle favorite"><Heart size={18} fill={movies.find((movie) => movie.id === selected.id)?.favorite ? 'currentColor' : 'none'} /></button><button className="remove-action" onClick={() => { setMovies((current) => current.filter((movie) => movie.id !== selected.id)); setSelected(null) }}>Remove</button></div>
        </> : <div className="modal-actions add-actions"><button className="primary-action" onClick={() => saveMovie(selected, 'watchlist')}><Bookmark size={16} /> Add to watchlist</button><button className="secondary-action" onClick={() => saveMovie(selected, 'watched')}><Check size={16} /> I&apos;ve watched it</button></div>}</div></section></div>}

      {showInstallHelp && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setShowInstallHelp(false)}><section className="install-modal" role="dialog" aria-modal="true" aria-labelledby="install-title"><button className="modal-close" onClick={() => setShowInstallHelp(false)} aria-label="Close installation instructions"><X size={19} /></button><div className="install-mark"><Clapperboard size={25} /></div><span className="section-kicker">TAKE REEL WITH YOU</span><h2 id="install-title">Your own little cinema.</h2><p>Install Reel on your iPhone for a full-screen app that works offline. Your diary stays on this device.</p><ol><li><span>1</span>Open this page in <strong>Safari</strong></li><li><span>2</span>Tap the <strong>Share</strong> button</li><li><span>3</span>Choose <strong>Add to Home Screen</strong></li></ol><button className="primary-action install-done" onClick={() => setShowInstallHelp(false)}>Got it</button></section></div>}
    </main>
  )
}

function Poster({ movie, className }: { movie: Pick<Result, 'title' | 'poster'>; className: string }) {
  const source = img(movie.poster)
  return source ? <img className={className} src={source} alt={`${movie.title} poster`} loading="lazy" /> : <div className={`${className} poster-fallback`} aria-label={`No poster available for ${movie.title}`}><Film size={25} /><span>{movie.title}</span></div>
}
