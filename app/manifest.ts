import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Letterboxd',
    short_name: 'Letterboxd',
    description: 'A personal film diary.',
    start_url: '/',
    display: 'standalone',
    background_color: '#10120f',
    theme_color: '#10120f',
    orientation: 'portrait-primary',
    icons: [
      { src: '/letterboxd-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  }
}
