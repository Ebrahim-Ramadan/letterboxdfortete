import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Letterboxd',
    short_name: 'Letterboxd',
    description: 'A personal film diary.',
    start_url: '/',
    display: 'standalone',
    background_color: '#171716',
    theme_color: '#171716',
    orientation: 'portrait-primary',
    icons: [
      { src: '/letterboxd-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  }
}
