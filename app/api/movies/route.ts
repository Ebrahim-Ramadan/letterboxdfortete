import { NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('query')?.trim()
  if (!query || query.length > 100) {
    return NextResponse.json({ error: 'Enter a movie title up to 100 characters.' }, { status: 400 })
  }

  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'Movie search is not configured yet.' }, { status: 503 })

  try {
    const url = new URL('https://api.themoviedb.org/3/search/movie')
    url.searchParams.set('query', query)
    url.searchParams.set('include_adult', 'false')
    url.searchParams.set('language', 'en-US')
    url.searchParams.set('api_key', apiKey)
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      next: { revalidate: 3600 },
    })
    if (!response.ok) return NextResponse.json({ error: 'TMDB could not complete that search. Try again shortly.' }, { status: 502 })
    const data = await response.json()
    const results = (Array.isArray(data.results) ? data.results : []).slice(0, 12).map((movie: {
      id: number
      title?: string
      release_date?: string
      poster_path?: string | null
      backdrop_path?: string | null
      vote_average?: number
      overview?: string
    }) => ({
      id: movie.id,
      title: String(movie.title ?? 'Untitled').slice(0, 200),
      year: movie.release_date?.slice(0, 4) ?? '',
      releaseDate: movie.release_date ?? '',
      poster: movie.poster_path ?? null,
      backdrop: movie.backdrop_path ?? null,
      rating: Number.isFinite(movie.vote_average) ? movie.vote_average ?? 0 : 0,
      overview: String(movie.overview ?? '').slice(0, 3000),
    }))
    return NextResponse.json({ results }, { headers: { 'Cache-Control': 'private, max-age=60' } })
  } catch {
    return NextResponse.json({ error: 'Movie search is temporarily unavailable.' }, { status: 502 })
  }
}
