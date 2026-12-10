import enAuth from './locales/en/auth.json';
import enBadges from './locales/en/badges.json';
import enBusinessCards from './locales/en/business-cards.json';
import enBundles from './locales/en/bundles.json';
import enCommon from './locales/en/common.json';
import enEmails from './locales/en/emails.json';
import enErrors from './locales/en/errors.json';
import enJobs from './locales/en/jobs.json';
import enLanding from './locales/en/landing.json';
import enNotifications from './locales/en/notifications.json';
import enRegistry from './locales/en/registry.json';
import enStudio from './locales/en/studio.json';
import enValidation from './locales/en/validation.json';
import frAuth from './locales/fr/auth.json';
import frBadges from './locales/fr/badges.json';
import frBusinessCards from './locales/fr/business-cards.json';
import frBundles from './locales/fr/bundles.json';
import frCommon from './locales/fr/common.json';
import frEmails from './locales/fr/emails.json';
import frErrors from './locales/fr/errors.json';
import frJobs from './locales/fr/jobs.json';
import frLanding from './locales/fr/landing.json';
import frNotifications from './locales/fr/notifications.json';
import frRegistry from './locales/fr/registry.json';
import frStudio from './locales/fr/studio.json';
import frValidation from './locales/fr/validation.json';
import { type MessageParams, type MessageTree, translate } from './translate';

export { listKeys, translate, type MessageParams, type MessageTree } from './translate';

/** Langues disponibles. Doit rester aligné avec SUPPORTED_LOCALES de @opportinities/shared. */
export const I18N_LOCALES = ['fr', 'en'] as const;
export type I18nLocale = (typeof I18N_LOCALES)[number];

/**
 * Catalogues par langue et par espace de noms :
 * - interface web (next-intl) : common, auth, errors, validation, jobs, studio, bundles, badges,
 *   landing ;
 * - emails transactionnels (API) : emails.
 * Format des messages : ICU (paramètres `{nom}`, pluriels), compatible next-intl.
 */
export const CATALOGS = {
  fr: {
    common: frCommon,
    auth: frAuth,
    errors: frErrors,
    validation: frValidation,
    jobs: frJobs,
    studio: frStudio,
    bundles: frBundles,
    badges: frBadges,
    businessCards: frBusinessCards,
    registry: frRegistry,
    notifications: frNotifications,
    landing: frLanding,
    emails: frEmails,
  },
  en: {
    common: enCommon,
    auth: enAuth,
    errors: enErrors,
    validation: enValidation,
    jobs: enJobs,
    studio: enStudio,
    bundles: enBundles,
    badges: enBadges,
    businessCards: enBusinessCards,
    registry: enRegistry,
    notifications: enNotifications,
    landing: enLanding,
    emails: enEmails,
  },
} as const satisfies Record<I18nLocale, Record<string, MessageTree>>;

export type Namespace = keyof (typeof CATALOGS)['fr'];

/**
 * Messages des composants client (envoyés au navigateur, sur chaque page). Les textes de
 * l'administration n'en font pas partie, sauf ceux du menu : ils partent seulement avec les
 * pages d'administration (`getAdminClientMessages`), ce qui allège toutes les autres pages.
 */
export function getClientMessages(locale: I18nLocale) {
  const catalog = CATALOGS[locale];
  const { admin, ...common } = catalog.common;
  return {
    common: { ...common, admin: { nav: admin.nav, badge: admin.badge } },
    auth: catalog.auth,
    errors: catalog.errors,
    validation: catalog.validation,
    jobs: catalog.jobs,
    notifications: catalog.notifications,
  };
}

/** Messages des pages d'administration : ceux de toutes les pages, textes d'administration compris. */
export function getAdminClientMessages(locale: I18nLocale) {
  return { ...getClientMessages(locale), common: CATALOGS[locale].common };
}

/**
 * Messages des pages du Career Studio et des dossiers : ceux de toutes les pages, plus les
 * espaces studio et bundles (environ un quart du volume), envoyés seulement là où ils servent.
 */
export function getStudioClientMessages(locale: I18nLocale) {
  const catalog = CATALOGS[locale];
  return {
    ...getClientMessages(locale),
    studio: catalog.studio,
    bundles: catalog.bundles,
    badges: catalog.badges,
    businessCards: catalog.businessCards,
  };
}

/**
 * Messages de l'interface web pour next-intl, côté serveur : ceux des composants client (studio
 * compris), plus
 * les textes rendus uniquement par le serveur (accueil, registres), qui ne partent pas au navigateur.
 */
export function getWebMessages(locale: I18nLocale) {
  const catalog = CATALOGS[locale];
  return {
    common: catalog.common,
    auth: catalog.auth,
    errors: catalog.errors,
    validation: catalog.validation,
    jobs: catalog.jobs,
    studio: catalog.studio,
    bundles: catalog.bundles,
    badges: catalog.badges,
    businessCards: catalog.businessCards,
    notifications: catalog.notifications,
    landing: catalog.landing,
    registry: catalog.registry,
  };
}

export type WebMessages = ReturnType<typeof getWebMessages>;

/** Traducteur simple (paramètres `{nom}`) lié à une langue et un espace de noms, pour l'API. */
export function getTranslator(
  locale: I18nLocale,
  namespace: Namespace,
): (key: string, params?: MessageParams) => string {
  const messages: MessageTree = CATALOGS[locale][namespace];
  return (key, params) => translate(messages, key, params);
}
