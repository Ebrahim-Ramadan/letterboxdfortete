import { Analytics } from '@vercel/analytics/next'
import { DM_Serif_Display, Geist } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import './globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const display = DM_Serif_Display({ subsets: ['latin'], weight: '400', variable: '--font-display' })

export const metadata: Metadata = {
  title: 'Reel — Your private film journal',
  description: 'Keep a private diary of every film you watch and every film you want to see.',
  applicationName: 'Reel',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Reel',
  },
  formatDetection: { telephone: false },
  manifest: '/manifest.webmanifest',
  generator: 'v0.app',
  icons: {
    icon: '/reel-icon.png',
    apple: '/reel-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#10120f',
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${geist.variable} ${display.variable} bg-background`}>
      <body className="antialiased font-sans">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
