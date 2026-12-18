import { NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: 'Invalid movie id.' }, { status: 400 })

  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'Movie details are not configured yet.' }, { status: 503 })

  try {
    const url = new URL(`https://api.themoviedb.org/3/movie/${id}`)
    url.searchParams.set('append_to_response', 'credits')
    url.searchParams.set('api_key', apiKey)
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      next: { revalidate: 86400 },
    })
    if (!response.ok) return NextResponse.json({ error: 'TMDB could not load movie details.' }, { status: 502 })
    const details = await response.json()
    const director = Array.isArray(details.credits?.crew)
      ? details.credits.crew.find((person: { job?: string }) => person.job === 'Director')?.name
      : undefined
    return NextResponse.json({
      director: typeof director === 'string' ? director.slice(0, 120) : '',
      poster: typeof details.poster_path === 'string' ? details.poster_path : null,
      backdrop: typeof details.backdrop_path === 'string' ? details.backdrop_path : null,
    }, {
      headers: { 'Cache-Control': 'private, max-age=3600' },
    })
  } catch {
    return NextResponse.json({ error: 'Movie details are temporarily unavailable.' }, { status: 502 })
  }
}
