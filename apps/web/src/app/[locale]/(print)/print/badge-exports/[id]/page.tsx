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

/** Traits de coupe aux quatre coins de la carte, hors de la carte (feuille A4). */
function CropMarks() {
  const mark = 'absolute bg-[#64748b]';
  const corners = [
    ['top-0 left-0', '-translate-x-full', '-translate-y-full'],
    ['top-0 right-0', 'translate-x-full', '-translate-y-full'],
    ['bottom-0 left-0', '-translate-x-full', 'translate-y-full'],
    ['bottom-0 right-0', 'translate-x-full', 'translate-y-full'],
  ] as const;
  return (
    <>
      {corners.map(([position, x, y]) => (
        <span key={position} aria-hidden="true" className={`absolute ${position}`}>
          <span className={`${mark} top-0 left-0 h-[0.2mm] w-[5mm] ${x} -translate-y-1/2`} />
          <span className={`${mark} top-0 left-0 h-[5mm] w-[0.2mm] -translate-x-1/2 ${y}`} />
        </span>
      ))}
    </>
  );
}

/**
 * Page d'impression d'un badge, ouverte uniquement par le Chromium de l'API, au format choisi :
 * « card » = une page au format exact de la carte (85,6 × 54 mm), pour les imprimantes à cartes ;
 * « a4 » = le badge à taille réelle au centre d'une feuille A4, avec traits de coupe, pour une
 * imprimante de bureau (impression à 100 %, sans ajustement à la page).
 */
export default async function BadgeExportPrintPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { token } = await searchParams;
  if (!UUID.test(id) || !token) notFound();
  const data = await renderData(id, token);
  if (!data) notFound();
  const labels = await badgeLabels(data.language);
  const sheet = data.format === 'a4';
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
      <style>{`@page { size: ${sheet ? 'A4' : `${width}mm ${height}mm`}; margin: 0; }
html, body { margin: 0; background: #ffffff !important; color-scheme: light; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.badge-page { width: ${sheet ? '210mm' : `${width}mm`}; height: ${sheet ? '296mm' : `${height}mm`}; overflow: hidden; display: grid; place-items: center; }
.badge-card { position: relative; width: ${width}mm; height: ${height}mm; }`}</style>
      <main data-print-ready="true" lang={data.language}>
        <section className="badge-page">
          <div className="badge-card">
            <BadgeCard {...card} />
            {sheet && <CropMarks />}
          </div>
        </section>
      </main>
    </>
  );
}
