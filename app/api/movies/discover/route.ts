import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

type TmdbMovie = {
  id: number
  title?: string
  release_date?: string
  poster_path?: string | null
  backdrop_path?: string | null
  vote_average?: number
  overview?: string
}

function mapMovie(movie: TmdbMovie) {
  return {
    id: movie.id,
    title: String(movie.title ?? 'Untitled').slice(0, 200),
    year: movie.release_date?.slice(0, 4) ?? '',
    releaseDate: movie.release_date ?? '',
    poster: movie.poster_path ?? null,
    backdrop: movie.backdrop_path ?? null,
    rating: Number.isFinite(movie.vote_average) ? movie.vote_average ?? 0 : 0,
    overview: String(movie.overview ?? '').slice(0, 3000),
  }
}

async function fetchFeed(name: string, id: number, params: Record<string, string>, apiKey: string) {
  const url = new URL('https://api.themoviedb.org/3/discover/movie')
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  url.searchParams.set('include_adult', 'false')
  url.searchParams.set('language', 'en-US')
  url.searchParams.set('api_key', apiKey)
  const response = await fetch(url, { next: { revalidate: 86400 } })
  if (!response.ok) throw new Error('TMDB could not complete movie discovery.')
  const data = await response.json()
  return {
    id,
    name,
    movies: (Array.isArray(data.results) ? (data.results as TmdbMovie[]) : []).slice(0, 10).map(mapMovie),
  }
}

export async function GET() {
  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'Movie discovery is not configured yet.' }, { status: 503 })

  try {
    const genresUrl = new URL('https://api.themoviedb.org/3/genre/movie/list')
    genresUrl.searchParams.set('language', 'en-US')
    genresUrl.searchParams.set('api_key', apiKey)
    const genresResponse = await fetch(genresUrl, { next: { revalidate: 86400 } })
    if (!genresResponse.ok) return NextResponse.json({ error: 'TMDB could not load movie genres.' }, { status: 502 })
    const genreData = await genresResponse.json()
    const preferredGenres = [
      'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary',
      'Drama', 'Family', 'Fantasy', 'Horror', 'Mystery', 'Romance',
      'Science Fiction', 'Thriller', 'Western',
    ]
    const genres = preferredGenres
      .map((name) => (genreData.genres as { id: number; name: string }[] | undefined)?.find((genre) => genre.name === name))
      .filter((genre): genre is { id: number; name: string } => Boolean(genre))

    const year = new Date().getFullYear()
    const feeds = await Promise.all([
      fetchFeed('Popular', -1, { sort_by: 'popularity.desc' }, apiKey),
      fetchFeed('Top Rated', -2, { sort_by: 'vote_average.desc', 'vote_count.gte': '1000' }, apiKey),
      fetchFeed(`${year} Movies`, -3, {
        'primary_release_date.gte': `${year}-01-01`,
        'primary_release_date.lte': `${year}-12-31`,
        sort_by: 'popularity.desc',
      }, apiKey),
      ...genres.map((genre) => fetchFeed(genre.name, genre.id, {
        with_genres: String(genre.id),
        sort_by: 'vote_average.desc',
        'vote_count.gte': '100',
      }, apiKey)),
    ])
    return NextResponse.json({ genres: feeds }, { headers: { 'Cache-Control': 'private, max-age=86400' } })
  } catch {
    return NextResponse.json({ error: 'Movie discovery is temporarily unavailable.' }, { status: 502 })
  }
}
