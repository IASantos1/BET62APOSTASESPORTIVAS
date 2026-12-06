import type { Metadata, Viewport } from 'next';
import Providers from '../providers/Providers';
import '../styles/theme.css';
import { themeScript } from '../lib/theme';

export const metadata: Metadata = {
  title: {
    default: 'BETFLEX Apostas Esportivas | Cassino e Desporto Vivo',
    template: '%s · BETFLEX',
  },
  description:
    'BETFLEX Apostas Esportivas · Apostas online em desporto, futebol ao vivo, cassino, slots e dealers reais. Bónus 100% até €300 + 250 giros grátis. Licenciado.',
  keywords: [
    'betflex',
    'apostas esportivas',
    'apostas online',
    'futebol',
    'cassino',
    'casino ao vivo',
    'slots',
    'apostas ao vivo',
    'bónus',
    'EUR',
    'MGA',
  ],
  authors: [{ name: 'BETFLEX' }],
  creator: 'BETFLEX',
  publisher: 'BETFLEX',
  applicationName: 'BETFLEX Apostas',
  manifest: '/manifest.json',
  themeColor: '#0a0e17',
  category: 'entertainment',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }, { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
    shortcut: '/favicon.svg',
    apple: '/icons/apple-touch-icon.png',
  },
  openGraph: {
    type: 'website',
    locale: 'pt_PT',
    url: 'https://betflex.example',
    title: 'BETFLEX Apostas Esportivas',
    description:
      'Plataforma futurista de apostas desportivas e cassino. Odds competitivas, mercado ao vivo, pagamentos rápidos em EUR.',
    siteName: 'BETFLEX',
    images: [
      {
        url: '/og-image.svg',
        width: 1200,
        height: 630,
        alt: 'BETFLEX Logo Neon',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BETFLEX Apostas Esportivas',
    description: 'O futuro das apostas · Futebol · Cassino · Ao Vivo',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black',
    title: 'BETFLEX',
  },
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
    },
  },
};

export const viewport: Viewport = {
  themeColor: '#0a0e17',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  minimumScale: 1,
  viewportFit: 'cover',
  colorScheme: 'dark light',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt"
      className="dark"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <style
          dangerouslySetInnerHTML={{
            // Fontes do sistema evitam downloads do Google Fonts durante o build do Docker.
            __html: ':root{--font-space:Inter,ui-sans-serif,system-ui,sans-serif;--font-mono:ui-monospace,SFMono-Regular,Menlo,monospace;}',
          }}
        />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
      </head>
      <body
        className="bg-bet62-bg text-white font-sans antialiased min-h-screen selection:bg-bet62-primary/30 selection:text-white"
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
