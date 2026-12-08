import { getClientMessages } from '@opportinities/i18n';
import { APP_NAME } from '@opportinities/shared';
import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { notFound } from 'next/navigation';
import { type ReactNode } from 'react';
import { CookieConsent } from '@/components/consent/cookie-consent';
import { FlagEmojiPolyfill } from '@/components/layout/flag-emoji-polyfill';
import { ThemeScript } from '@/components/theme/theme-script';
import { Toaster } from '@/components/ui/toast';
import { routing } from '@/i18n/routing';
import { publicPageMetadata, SITE_URL } from '@/lib/seo';
import '../globals.css';

// Plus Jakarta Sans (police variable 200-800) est téléchargée au build et servie depuis notre domaine :
// aucun appel à Google côté client.
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-jakarta',
  display: 'swap',
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations('common.meta');
  const title = `${APP_NAME} · ${t('tagline')}`;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: `%s · ${APP_NAME}` },
    description: t('description'),
    applicationName: APP_NAME,
    keywords: t('keywords')
      .split(',')
      .map((word) => word.trim()),
    creator: APP_NAME,
    publisher: APP_NAME,
    category: 'jobs',
    // Extraits complets et grandes images autorisés dans les résultats (moteurs et assistants).
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, 'max-snippet': -1, 'max-image-preview': 'large' },
    },
    // Codes fournis par Google Search Console et Bing Webmaster Tools (aucun par défaut).
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
      other: process.env.BING_SITE_VERIFICATION
        ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION }
        : undefined,
    },
    // Aperçu de partage par défaut ; chaque page publique précise le sien et son adresse canonique.
    openGraph: publicPageMetadata({ locale, path: '/', title, description: t('description') })
      .openGraph,
    twitter: { card: 'summary_large_image' },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111829' },
  ],
};

export default async function LocaleLayout({
  children,
  params,
}: Readonly<{ children: ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const t = await getTranslations('common.nav');

  return (
    // La classe .dark est posée par le script ci-dessous avant le premier affichage.
    <html
      lang={locale}
      className={jakarta.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        {/* Seuls les messages des composants client partent au navigateur (pas ceux de l'accueil). */}
        <NextIntlClientProvider messages={getClientMessages(locale)}>
          <FlagEmojiPolyfill />
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface-raised focus:px-4 focus:py-2 focus:shadow"
          >
            {t('skipToContent')}
          </a>
          {/* Chaque groupe fournit sa structure : site public (site) ou espace connecté (app). */}
          {children}
          <CookieConsent />
          <Toaster />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
