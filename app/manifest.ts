import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Reel — Personal Film Journal',
    short_name: 'Reel',
    description: 'Your private little corner of cinema.',
    start_url: '/',
    display: 'standalone',
    background_color: '#10120f',
    theme_color: '#10120f',
    orientation: 'portrait-primary',
    icons: [
      { src: '/reel-icon.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
      { src: '/reel-mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  }
}
