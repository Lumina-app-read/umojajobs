import { APP_NAME } from '@opportinities/shared';
import { Hero } from '@/features/landing/hero';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  BRAND_ALTERNATE_NAMES,
  jsonLd,
  organizationJsonLd,
  publicPageMetadata,
  SITE_URL,
} from '@/lib/seo';
import {
  Faq,
  FinalCta,
  HowItWorks,
  JobsSection,
  ShareSection,
  StudioSection,
  TrustBand,
} from '@/features/landing/sections';

/**
 * Page d'accueil (étape D4). Objectif : faire créer un compte. Les identifiants des sections
 * (`jobs`, `share`, `career-studio`, `how-it-works`) sont ceux de la navigation (`nav-items.ts`).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations('common.meta');
  const metadata = publicPageMetadata({
    locale,
    path: '/',
    title: `${APP_NAME} · ${t('tagline')}`,
    description: t('description'),
  });
  // Titre complet : le modèle « … · CM-Services » ne s'applique pas à l'accueil.
  return { ...metadata, title: { absolute: metadata.title } };
}

/** Questions de la section FAQ de l'accueil, reprises dans les données structurées. */
const FAQ_ITEMS = [1, 2, 3, 4, 5, 6, 7] as const;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [meta, faq] = await Promise.all([
    getTranslations('common.meta'),
    getTranslations('landing.faq'),
  ]);
  // Organisation, site (avec recherche) et questions fréquentes : ce que les moteurs et les
  // assistants IA reprennent pour présenter CM-Services.
  const structured = jsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      organizationJsonLd(meta('summary')),
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: APP_NAME,
        alternateName: BRAND_ALTERNATE_NAMES,
        url: `${SITE_URL}/${locale}`,
        description: meta('description'),
        inLanguage: locale,
        publisher: { '@id': `${SITE_URL}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}/${locale}/jobs?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'FAQPage',
        inLanguage: locale,
        mainEntity: FAQ_ITEMS.map((n) => ({
          '@type': 'Question',
          name: faq(`q${n}`),
          acceptedAnswer: { '@type': 'Answer', text: faq(`a${n}`) },
        })),
      },
    ],
  });
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structured }} />
      <Hero />
      <TrustBand />
      <HowItWorks />
      <JobsSection />
      <StudioSection />
      <ShareSection />
      <Faq />
      <FinalCta />
    </>
  );
}
