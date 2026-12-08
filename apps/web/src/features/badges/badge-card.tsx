import {
  type BadgeContent,
  type BadgeImageSlot,
  type BadgeTemplate,
  BADGE_CATEGORY_COLORS,
  BADGE_PATTERNS,
  DEFAULT_BADGE_COLOR,
  type Locale,
  readableTextOn,
} from '@opportinities/shared';
import { UserRound } from 'lucide-react';
import { create as createQr } from 'qrcode';
import { type CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { type BadgeLabels } from './card-labels';
import { fitText } from './fit-text';

/**
 * Largeur de la colonne des valeurs de chaque modèle, en % de la largeur de la carte : elle
 * fixe la place d'une ligne (texte légèrement réduit, puis abrégé, jamais coupé sur deux lignes).
 */
const VALUE_WIDTH: Record<BadgeTemplate, number> = { corporate: 26.9, modern: 21.5, minimal: 48 };

export interface BadgeCardProps {
  template: BadgeTemplate;
  language: Locale;
  content: BadgeContent;
  labels: BadgeLabels;
  /** Adresse de chaque image disponible (aperçu privé ou page d'impression). */
  images: Partial<Record<BadgeImageSlot, string>>;
  /** Adresse complète de la page de vérification, encodée dans le code QR. */
  verificationUrl: string;
  /** Impression : rectangle exact de la carte, sans arrondi ni ombre. */
  variant?: 'screen' | 'print';
  /** Filigrane diagonal de l'aperçu (« APERÇU ») : une capture d'écran ne vaut pas un badge. */
  watermark?: string;
  className?: string;
}

/** Chemins SVG des codes QR déjà calculés (l'aperçu se redessine à chaque frappe). */
const QR_CACHE = new Map<string, { size: number; path: string }>();

function qrPath(text: string): { size: number; path: string } {
  const cached = QR_CACHE.get(text);
  if (cached) return cached;
  const { modules } = createQr(text, { errorCorrectionLevel: 'M' });
  let path = '';
  for (let y = 0; y < modules.size; y += 1) {
    for (let x = 0; x < modules.size; x += 1) {
      if (modules.get(y, x)) path += `M${x} ${y}h1v1h-1z`;
    }
  }
  const result = { size: modules.size, path };
  if (QR_CACHE.size > 20) QR_CACHE.clear();
  QR_CACHE.set(text, result);
  return result;
}

/** Code QR en SVG (marge de 2 modules), net à toutes les tailles et à l'impression. */
export function QrCode({
  value,
  className,
  color = '#0b1220',
}: {
  value: string;
  className?: string;
  /** Couleur des modules (foncée, sur fond blanc, pour rester lisible). */
  color?: string;
}) {
  const { size, path } = qrPath(value);
  return (
    <svg
      viewBox={`-2 -2 ${size + 4} ${size + 4}`}
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#ffffff" />
      <path d={path} fill={color} />
    </svg>
  );
}

function formatValidity(value: string, language: Locale): string {
  if (!BADGE_PATTERNS.date.test(value)) return '';
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day, 12)),
  );
}

function Photo({ src, label, className }: { src?: string; label: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- image privée servie par l'API
    <img src={src} alt="" className={cn('object-cover', className)} />
  ) : (
    <div
      className={cn('grid place-items-center bg-[#eef2f7] text-[#64748b]', className)}
      aria-label={label}
    >
      <UserRound className="size-[45%]" strokeWidth={1.5} aria-hidden="true" />
    </div>
  );
}

function Logo({ src, className }: { src?: string; className?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- image privée servie par l'API
  return <img src={src} alt="" className={cn('object-contain', className)} />;
}

/**
 * Badge professionnel au format carte (85,6 × 54 mm), recto ou verso. Toutes les mesures sont
 * relatives à la largeur de la carte (unités cqw) : le même composant sert l'aperçu, à toutes
 * les tailles d'écran, et l'impression PDF à l'échelle réelle. Aucune donnée n'est inventée :
 * un champ vide n'apparaît pas.
 */
export function BadgeCard(props: BadgeCardProps) {
  const accent = BADGE_PATTERNS.color.test(props.content.accentColor)
    ? props.content.accentColor
    : DEFAULT_BADGE_COLOR;
  const style = {
    '--accent': accent,
    '--on-accent': readableTextOn(accent),
  } as CSSProperties;
  return (
    <div className={cn('@container w-full', props.className)}>
      <div
        lang={props.language}
        style={style}
        className={cn(
          'relative aspect-[85.6/54] w-full overflow-hidden bg-white font-sans text-[#0b1220] select-none',
          props.variant !== 'print' && 'rounded-[3.7cqw] shadow-[0_0_0_1px_rgb(15_23_42/0.08)]',
        )}
      >
        <Front {...props} />
        {props.watermark && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden"
          >
            <span className="-rotate-[18deg] rounded-[1cqw] border-[0.5cqw] border-[#0b1220]/25 px-[3cqw] py-[0.6cqw] text-[9cqw] font-extrabold tracking-[0.2em] text-[#0b1220]/20 uppercase">
              {props.watermark}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Fiche d'identité du recto, en deux colonnes : libellé en capitales suivi de points de
 * conduite, puis l'information du titulaire. Les lignes vides n'apparaissent pas ; le nom
 * reste toujours affiché (ou son exemple grisé tant qu'il n'est pas saisi).
 */
function Identity({ content, labels, language, template }: BadgeCardProps) {
  const { holder } = content;
  const width = VALUE_WIDTH[template];
  const job = fitText(holder.jobTitle, width);
  const department = fitText(holder.department, width);
  const rows: { key: string; label: string; value: string; strong: boolean; size?: number }[] = [
    { key: 'name', label: labels.fullName, value: holder.fullName, strong: true },
    { key: 'job', label: labels.jobTitle, value: job.text, strong: false, size: job.fontCqw },
    { key: 'id', label: labels.employeeId, value: holder.employeeId, strong: false },
    {
      key: 'department',
      label: labels.department,
      value: department.text,
      strong: false,
      size: department.fontCqw,
    },
    {
      key: 'valid',
      label: labels.validUntil,
      value: formatValidity(content.validUntil, language),
      strong: false,
    },
  ].filter((row) => row.key === 'name' || row.value);
  return (
    <dl className="grid grid-cols-[19.5cqw_minmax(0,1fr)] content-start gap-x-[1.6cqw] gap-y-[1.5cqw]">
      {rows.map((row) => (
        <div key={row.key} className="contents">
          <dt className="flex min-w-0 items-end gap-[0.6cqw] self-start pt-[0.9cqw] text-[1.75cqw] leading-[1.2] font-semibold tracking-[0.03em] text-[#475569] uppercase">
            <span className="shrink-0">{row.label}</span>
            <span
              aria-hidden="true"
              className="mb-[0.45cqw] min-w-[1.5cqw] flex-1 border-b-[0.32cqw] border-dotted border-[#94a3b8]"
            />
          </dt>
          <dd
            style={row.size ? { fontSize: `${row.size}cqw` } : undefined}
            className={cn(
              'min-w-0 leading-[1.2] text-[#0b1220]',
              row.strong
                ? 'line-clamp-2 text-[2.9cqw] font-bold uppercase'
                : 'text-[2.6cqw] font-semibold',
              !row.strong && 'truncate',
            )}
          >
            {row.value || <span className="text-[#94a3b8]">{labels.namePlaceholder}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Code QR de vérification, à côté de la fiche, avec la mention de la plateforme. */
function VerificationQr({ verificationUrl, labels }: BadgeCardProps) {
  return (
    <div className="flex w-[14cqw] shrink-0 flex-col items-center gap-[0.8cqw] self-end">
      <div className="rounded-[1cqw] bg-white p-[0.6cqw] ring-[0.3cqw] ring-[#e2e8f0]">
        <QrCode value={verificationUrl} className="block size-[12.4cqw]" />
      </div>
      <p className="text-center text-[1.45cqw] leading-[1.2] font-medium text-[#64748b]">
        {labels.createdOn}
      </p>
    </div>
  );
}

/** Bande de catégorie en bas du recto : vert (personnel), orange (contractant), rouge (visiteur). */
function CategoryBand({ content, labels }: BadgeCardProps) {
  return (
    <div
      className="flex h-[9cqw] shrink-0 items-center justify-center text-[3.6cqw] font-extrabold tracking-[0.32em] text-white uppercase"
      style={{ backgroundColor: BADGE_CATEGORY_COLORS[content.category] }}
    >
      {labels.category[content.category]}
    </div>
  );
}

function CompanyName({ content, labels, className }: BadgeCardProps & { className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="line-clamp-2 text-[3.4cqw] leading-tight font-bold">
        {content.company.name || <span className="opacity-60">{labels.companyPlaceholder}</span>}
      </p>
      {content.company.tagline && (
        <p className="truncate text-[2.3cqw] leading-tight opacity-80">{content.company.tagline}</p>
      )}
    </div>
  );
}

function Front(props: BadgeCardProps) {
  const { template, images, labels } = props;

  if (template === 'modern') {
    return (
      <div className="flex h-full flex-col">
        <div className="flex min-h-0 flex-1">
          <div className="flex w-[33%] items-center justify-center bg-(--accent) px-[3cqw]">
            <Photo
              src={images.photo}
              label={labels.photoMissing}
              className="aspect-[3/4] w-[22cqw] rounded-[1.8cqw] ring-[0.7cqw] ring-white/90"
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-[2.6cqw] px-[4cqw] pt-[3.6cqw]">
            <div className="flex items-start justify-between gap-[2cqw]">
              <CompanyName {...props} />
              <Logo src={images.logo} className="h-[7.5cqw] max-w-[20cqw] shrink-0" />
            </div>
            <div className="flex min-h-0 items-start gap-[2.4cqw]">
              <div className="min-w-0 flex-1">
                <Identity {...props} />
              </div>
              <VerificationQr {...props} />
            </div>
          </div>
        </div>
        <CategoryBand {...props} />
      </div>
    );
  }

  if (template === 'minimal') {
    return (
      <div className="flex h-full flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-[2.4cqw] px-[4.5cqw] pt-[3.4cqw]">
          <div className="flex items-center gap-[2.5cqw] border-b-[0.35cqw] border-(--accent) pb-[1.8cqw]">
            <Logo src={images.logo} className="h-[7cqw] max-w-[22cqw]" />
            <CompanyName {...props} className="flex-1" />
            <Logo src={images.secondaryLogo} className="h-[5.5cqw] max-w-[15cqw]" />
          </div>
          <div className="flex min-h-0 flex-1 items-start gap-[3.5cqw]">
            <div className="min-w-0 flex-1 pt-[0.4cqw]">
              <Identity {...props} />
            </div>
            <div className="flex w-[17cqw] shrink-0 flex-col items-center gap-[1.2cqw]">
              <Photo
                src={images.photo}
                label={labels.photoMissing}
                className="aspect-[3/4] w-[14.5cqw] rounded-[1.2cqw] ring-[0.3cqw] ring-[#e2e8f0]"
              />
              <div className="rounded-[0.9cqw] bg-white p-[0.5cqw] ring-[0.3cqw] ring-[#e2e8f0]">
                <QrCode value={props.verificationUrl} className="block size-[13.5cqw]" />
              </div>
            </div>
          </div>
        </div>
        <CategoryBand {...props} />
      </div>
    );
  }

  // Entreprise (par défaut) : bandeau de couleur, photo à gauche, fiche à droite.
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[14cqw] shrink-0 items-center gap-[2.5cqw] bg-(--accent) px-[4.5cqw] text-(--on-accent)">
        {images.logo && (
          <span className="grid h-[10cqw] max-w-[24cqw] place-items-center rounded-[1.4cqw] bg-white px-[1.5cqw]">
            <Logo src={images.logo} className="h-[7.5cqw] max-w-[21cqw]" />
          </span>
        )}
        <CompanyName {...props} className="flex-1" />
        {images.secondaryLogo && (
          <span className="grid h-[8.5cqw] max-w-[18cqw] place-items-center rounded-[1.2cqw] bg-white px-[1.2cqw]">
            <Logo src={images.secondaryLogo} className="h-[6cqw] max-w-[15.5cqw]" />
          </span>
        )}
      </div>
      <div className="flex min-h-0 flex-1 items-start gap-[4cqw] px-[4.5cqw] pt-[3.4cqw]">
        <Photo
          src={images.photo}
          label={labels.photoMissing}
          className="aspect-[3/4] w-[21cqw] shrink-0 rounded-[1.5cqw] ring-[0.35cqw] ring-[#e2e8f0]"
        />
        <div className="min-w-0 flex-1 pt-[0.6cqw]">
          <Identity {...props} />
        </div>
        <VerificationQr {...props} />
      </div>
      <CategoryBand {...props} />
    </div>
  );
}
