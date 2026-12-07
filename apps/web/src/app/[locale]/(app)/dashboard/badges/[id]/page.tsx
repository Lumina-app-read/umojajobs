import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BadgeEditor } from '@/features/badges/badge-editor';
import { badgeLabels } from '@/features/badges/card-labels';
import { getBadge } from '@/lib/api/server';
import { requireUser } from '@/lib/auth-guard';
import { SITE_URL } from '@/lib/seo';

type Params = Promise<{ id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('badges');
  return { title: t('title') };
}

/** Éditeur d'un badge : saisie à gauche, aperçu recto et verso à droite. */
export default async function BadgePage({ params }: { params: Params }) {
  await requireUser();
  const badge = await getBadge((await params).id);
  if (!badge) notFound();
  // Mentions imprimées dans la langue du badge, quelle que soit celle de l'interface.
  const labels = { fr: await badgeLabels('fr'), en: await badgeLabels('en') };
  return <BadgeEditor initial={badge} labels={labels} siteUrl={SITE_URL} />;
}
