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
    const preferredGenres = ['Drama', 'Comedy', 'Science Fiction']
    const genres = preferredGenres
      .map((name) => (genreData.genres as { id: number; name: string }[] | undefined)?.find((genre) => genre.name === name))
      .filter((genre): genre is { id: number; name: string } => Boolean(genre))

    const feeds = await Promise.all(genres.map(async (genre) => {
      const url = new URL('https://api.themoviedb.org/3/discover/movie')
      url.searchParams.set('with_genres', String(genre.id))
      url.searchParams.set('sort_by', 'vote_average.desc')
      url.searchParams.set('vote_count.gte', '100')
      url.searchParams.set('include_adult', 'false')
      url.searchParams.set('language', 'en-US')
      url.searchParams.set('api_key', apiKey)
      const response = await fetch(url, { next: { revalidate: 3600 } })
      if (!response.ok) throw new Error('TMDB could not complete movie discovery.')
      const data = await response.json()
      return {
        id: genre.id,
        name: genre.name,
        movies: (Array.isArray(data.results) ? (data.results as TmdbMovie[]) : []).slice(0, 10).map(mapMovie),
      }
    }))
    return NextResponse.json({ genres: feeds }, { headers: { 'Cache-Control': 'private, max-age=3600' } })
  } catch {
    return NextResponse.json({ error: 'Movie discovery is temporarily unavailable.' }, { status: 502 })
  }
}
