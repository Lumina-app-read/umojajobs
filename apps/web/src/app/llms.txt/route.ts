import { APP_NAME, type Locale } from '@opportinities/shared';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { BRAND_ALTERNATE_NAMES, SITE_URL } from '@/lib/seo';

/** Régénéré au plus toutes les heures. */
export const revalidate = 3600;

const FAQ_ITEMS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Une partie du fichier, dans une langue : présentation, pages publiques, questions fréquentes. */
async function section(locale: Locale): Promise<string> {
  const [meta, faq] = await Promise.all([
    getTranslations({ locale, namespace: 'common.meta' }),
    getTranslations({ locale, namespace: 'landing.faq' }),
  ]);
  const base = `${SITE_URL}/${locale}`;
  return [
    `## ${meta('llms.title')} (${locale})`,
    '',
    meta('summary'),
    '',
    `### ${meta('llms.pages')}`,
    '',
    `- [${meta('llms.home')}](${base}): ${meta('description')}`,
    `- [${meta('llms.jobs')}](${base}/jobs)`,
    `- [${meta('llms.terms')}](${base}/terms)`,
    `- [${meta('llms.privacy')}](${base}/privacy)`,
    '',
    `### ${meta('llms.faq')}`,
    '',
    ...FAQ_ITEMS.map((n) => `- **${faq(`q${n}`)}** ${faq(`a${n}`)}`),
    '',
  ].join('\n');
}

/**
 * /llms.txt : résumé de CM-Services lisible par les assistants IA (proposition llmstxt.org),
 * en français et en anglais. Uniquement des contenus publics ; aucune donnée d'utilisateur.
 */
export async function GET(): Promise<Response> {
  const meta = await getTranslations({ locale: routing.defaultLocale, namespace: 'common.meta' });
  const parts = await Promise.all(routing.locales.map((locale) => section(locale)));
  const body = [
    `# ${APP_NAME}`,
    '',
    `> ${meta('summary')}`,
    '',
    `${meta('llms.alsoKnownAs')} : ${BRAND_ALTERNATE_NAMES.join(', ')}.`,
    `${meta('llms.sitemap')} : ${SITE_URL}/sitemap.xml`,
    '',
    ...parts,
  ].join('\n');
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
