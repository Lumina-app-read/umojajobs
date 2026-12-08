import {
  BUSINESS_CARD_MM,
  BUSINESS_CARD_SHEET,
  type BusinessCardRenderData,
} from '@opportinities/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  type BusinessCardSide,
  BusinessCardView,
} from '@/features/business-cards/business-card-view';
import { API_INTERNAL_URL } from '@/lib/api/internal';

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f-]{36}$/i;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
};

/** Données de l'export, lues avec le jeton signé transmis par l'API (aucune session). */
async function renderData(id: string, token: string): Promise<BusinessCardRenderData | null> {
  const response = await fetch(
    `${API_INTERNAL_URL}/api/v1/internal/business-card-exports/${id}/render-data?token=${encodeURIComponent(token)}`,
    { headers: { Accept: 'application/json' }, cache: 'no-store' },
  ).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json()) as BusinessCardRenderData;
}

const { width, height } = BUSINESS_CARD_MM;
const { columns, rows } = BUSINESS_CARD_SHEET;
const SHEET = { width: 210, height: 296 };
const GRID = { width: columns * width, height: rows * height };
const MARK = { gap: 1.5, length: 5 };

/**
 * Traits de coupe autour de la planche, dans le prolongement de chaque ligne de coupe
 * (les cartes sont jointives : une coupe sépare deux cartes).
 */
function CropMarks() {
  const line = 'absolute bg-[#64748b]';
  const outside = MARK.gap + MARK.length;
  const xs = Array.from({ length: columns + 1 }, (_, index) => index * width);
  const ys = Array.from({ length: rows + 1 }, (_, index) => index * height);
  return (
    <>
      {xs.flatMap((x) =>
        [-outside, GRID.height + MARK.gap].map((top) => (
          <span
            key={`v${x}-${top}`}
            aria-hidden="true"
            className={line}
            style={{
              left: `${x - 0.1}mm`,
              top: `${top}mm`,
              width: '0.2mm',
              height: `${MARK.length}mm`,
            }}
          />
        )),
      )}
      {ys.flatMap((y) =>
        [-outside, GRID.width + MARK.gap].map((left) => (
          <span
            key={`h${y}-${left}`}
            aria-hidden="true"
            className={line}
            style={{
              top: `${y - 0.1}mm`,
              left: `${left}mm`,
              height: '0.2mm',
              width: `${MARK.length}mm`,
            }}
          />
        )),
      )}
    </>
  );
}

/**
 * Page d'impression d'une carte de visite, ouverte uniquement par le Chromium de l'API :
 * « card » = deux pages au format exact de la carte (recto puis verso), pour un imprimeur ;
 * « a4 » = planche de 10 cartes (2 × 5) avec traits de coupe, rectos en page 1 et versos en
 * page 2. La planche est centrée : en recto verso (retournement sur le bord long), chaque verso
 * tombe derrière son recto.
 */
export default async function BusinessCardExportPrintPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { token } = await searchParams;
  if (!UUID.test(id) || !token) notFound();
  const data = await renderData(id, token);
  if (!data) notFound();
  const sheet = data.format === 'a4';
  const face = (side: BusinessCardSide) => (
    <BusinessCardView
      side={side}
      template={data.templateKey}
      content={data.content}
      logo={data.logo ?? undefined}
      // Champ vide : rien d'imprimé (pas de texte d'exemple sur le PDF).
      labels={{ namePlaceholder: '', companyPlaceholder: '' }}
      variant="print"
    />
  );

  return (
    <>
      <style>{`@page { size: ${sheet ? 'A4' : `${width}mm ${height}mm`}; margin: 0; }
html, body { margin: 0; background: #ffffff !important; color-scheme: light; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.card-page { width: ${sheet ? SHEET.width : width}mm; height: ${sheet ? SHEET.height : height}mm; overflow: hidden; display: grid; place-items: center; break-after: page; }
.card-page:last-child { break-after: auto; }
.card-grid { position: relative; display: grid; grid-template-columns: repeat(${columns}, ${width}mm); grid-auto-rows: ${height}mm; }
.card-one { width: ${width}mm; height: ${height}mm; }`}</style>
      <main data-print-ready="true" lang={data.language}>
        {(['front', 'back'] as const).map((side) => (
          <section key={side} className="card-page">
            {sheet ? (
              <div className="card-grid">
                {Array.from({ length: columns * rows }, (_, index) => (
                  <div key={index} className="card-one">
                    {face(side)}
                  </div>
                ))}
                <CropMarks />
              </div>
            ) : (
              <div className="card-one">{face(side)}</div>
            )}
          </section>
        ))}
      </main>
    </>
  );
}
