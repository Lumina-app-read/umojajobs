import { BADGE_CARD_MM, type BadgeRenderData } from '@opportinities/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BadgeCard } from '@/features/badges/badge-card';
import { badgeLabels } from '@/features/badges/card-labels';
import { API_INTERNAL_URL } from '@/lib/api/internal';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f-]{36}$/i;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
};

/** Données de l'export, lues avec le jeton signé transmis par l'API (aucune session). */
async function renderData(id: string, token: string): Promise<BadgeRenderData | null> {
  const response = await fetch(
    `${API_INTERNAL_URL}/api/v1/internal/badge-exports/${id}/render-data?token=${encodeURIComponent(token)}`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
  ).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json()) as BadgeRenderData;
}

const { width, height } = BADGE_CARD_MM;

/**
 * Page d'impression d'un badge, ouverte uniquement par le Chromium de l'API : deux pages au
 * format exact de la carte (85,6 × 54 mm), recto puis verso, couleurs imprimées telles quelles.
 */
export default async function BadgeExportPrintPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { token } = await searchParams;
  if (!UUID.test(id) || !token) notFound();
  const data = await renderData(id, token);
  if (!data) notFound();
  const labels = await badgeLabels(data.language);
  const card = {
    template: data.templateKey,
    language: data.language,
    content: data.content,
    labels,
    images: data.images,
    verificationUrl: data.verificationUrl,
    variant: 'print' as const,
  };

  return (
    <>
      <style>{`@page { size: ${width}mm ${height}mm; margin: 0; }
html, body { margin: 0; background: #ffffff !important; color-scheme: light; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.badge-page { width: ${width}mm; height: ${height}mm; overflow: hidden; break-after: page; }
.badge-page:last-child { break-after: auto; }`}</style>
      <main data-print-ready="true" lang={data.language}>
        <section className="badge-page">
          <BadgeCard {...card} side="front" />
        </section>
        <section className="badge-page">
          <BadgeCard {...card} side="back" />
        </section>
      </main>
    </>
  );
}
