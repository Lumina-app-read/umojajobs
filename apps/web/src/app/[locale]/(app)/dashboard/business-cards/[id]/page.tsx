import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BusinessCardEditor } from '@/features/business-cards/business-card-editor';
import { getBusinessCard } from '@/lib/api/server';
import { requireUser } from '@/lib/auth-guard';

type Params = Promise<{ id: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('businessCards');
  return { title: t('title') };
}

/** Éditeur d'une carte de visite : saisie à gauche, aperçu recto et verso à droite. */
export default async function BusinessCardPage({ params }: { params: Params }) {
  await requireUser();
  const card = await getBusinessCard((await params).id);
  if (!card) notFound();
  return <BusinessCardEditor initial={card} />;
}
