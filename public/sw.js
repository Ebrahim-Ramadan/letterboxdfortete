const CACHE_NAME = 'letterboxd-shell-v3'
const POSTER_CACHE = 'letterboxd-posters-v1'
const POSTER_LIMIT = 300
const APP_SHELL = ['/']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME && key !== POSTER_CACHE).map((key) => caches.delete(key)))))
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method === 'GET' && url.hostname === 'image.tmdb.org') {
    event.respondWith(posterResponse(request))
    return
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put('/', response.clone()))
      return response
    }).catch(() => caches.match('/')))
    return
  }

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok && (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/fonts/'))) {
      caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()))
    }
    return response
  })))
})

// Posters never change for a given path, so serve them from the device after the first view.
async function posterResponse(request) {
  const cache = await caches.open(POSTER_CACHE)
  const cached = await cache.match(request.url)
  if (cached) return cached
  try {
    const response = await fetch(request.url, { mode: 'cors', credentials: 'omit' })
    if (response.ok) {
      cache.put(request.url, response.clone()).then(() => trimPosters(cache)).catch(() => undefined)
    }
    return response
  } catch {
    return fetch(request)
  }
}

async function trimPosters(cache) {
  const keys = await cache.keys()
  if (keys.length > POSTER_LIMIT) await Promise.all(keys.slice(0, keys.length - POSTER_LIMIT).map((key) => cache.delete(key)))
}
