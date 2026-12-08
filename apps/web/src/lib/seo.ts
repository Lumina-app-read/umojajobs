import { APP_NAME } from '@opportinities/shared';
import { routing } from '@/i18n/routing';

/** Adresse publique du site (production : variable d'environnement SITE_URL). */
export const SITE_URL = (
  process.env.SITE_URL ??
  process.env.APP_URL ??
  'http://localhost:3000'
).replace(/\/+$/, '');

/**
 * Adresse canonique et versions linguistiques d'une page (chemin sans langue, ex. « /jobs »).
 * La version française sert aussi de version par défaut.
 */
export function localizedAlternates(locale: string, path: string) {
  const suffix = path === '/' ? '' : path;
  return {
    canonical: `/${locale}${suffix}`,
    languages: {
      ...Object.fromEntries(routing.locales.map((entry) => [entry, `/${entry}${suffix}`])),
      'x-default': `/${routing.defaultLocale}${suffix}`,
    },
  };
}

/**
 * Graphies du nom que les gens tapent dans un moteur ou demandent à un assistant IA : déclarées
 * dans les données structurées (alternateName) pour que toutes mènent au site.
 */
export const BRAND_ALTERNATE_NAMES = ['CM Services', 'CMServices', 'CM-Service', 'CM Service'];

/** Logo carré utilisé par les moteurs (fiche de l'organisation). */
export const BRAND_LOGO_PATH = '/icon.png';

/** Fiche de l'organisation (schema.org), commune aux pages qui la citent. */
export function organizationJsonLd(description: string) {
  return {
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: APP_NAME,
    alternateName: BRAND_ALTERNATE_NAMES,
    url: SITE_URL,
    logo: { '@type': 'ImageObject', url: `${SITE_URL}${BRAND_LOGO_PATH}`, width: 512, height: 512 },
    description,
    areaServed: { '@type': 'Place', name: 'Africa' },
    knowsLanguage: ['fr', 'en'],
  };
}

/** JSON sûr dans une balise script : « < » échappé, la balise ne peut pas être refermée. */
export const jsonLd = (data: unknown): string => JSON.stringify(data).replace(/</g, '\\u003c');

/**
 * Métadonnées d'une page publique : adresse canonique, versions linguistiques et aperçu de partage
 * (réseaux sociaux, messageries) avec le titre et la description de la page.
 */
export function publicPageMetadata(input: {
  locale: string;
  path: string;
  title: string;
  description: string;
  type?: 'website' | 'article';
}) {
  return {
    title: input.title,
    description: input.description,
    alternates: localizedAlternates(input.locale, input.path),
    openGraph: {
      type: input.type ?? 'website',
      siteName: APP_NAME,
      title: input.title,
      description: input.description,
      url: `/${input.locale}${input.path === '/' ? '' : input.path}`,
      locale: input.locale === 'en' ? 'en_US' : 'fr_FR',
      images: [{ url: '/images/logos/logo-white.png', width: 3264, height: 2169, alt: APP_NAME }],
    },
  };
}
