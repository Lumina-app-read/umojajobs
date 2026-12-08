import {
  BADGE_PATTERNS,
  type BusinessCardContent,
  type BusinessCardTemplate,
  businessCardVcard,
  readableTextOn,
} from '@opportinities/shared';
import { Globe, Mail, MapPin, Phone, Smartphone, type LucideIcon } from 'lucide-react';
import { type CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { QrCode } from '@/features/badges/badge-card';

export type BusinessCardSide = 'front' | 'back';

export interface BusinessCardViewProps {
  side: BusinessCardSide;
  template: BusinessCardTemplate;
  content: BusinessCardContent;
  logo?: string;
  labels: { namePlaceholder: string; companyPlaceholder: string };
  /** Impression : rectangle exact, sans arrondi ni ombre. */
  variant?: 'screen' | 'print';
  /** Filigrane de l'aperçu. */
  watermark?: string;
  className?: string;
}

/** Contenu du code QR du verso : fiche contact, site, ou rien. */
export function businessCardQrValue(content: BusinessCardContent): string | null {
  if (content.qr === 'vcard' && content.person.fullName.trim()) return businessCardVcard(content);
  if (content.qr === 'website' && content.contact.website) return content.contact.website;
  return null;
}

function Logo({ src, className }: { src?: string; className?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- image privée servie par l'API
  return <img src={src} alt="" className={cn('object-contain', className)} />;
}

/** Coordonnées du recto, une par ligne, avec leur pictogramme. */
function Contacts({ content, light }: { content: BusinessCardContent; light?: boolean }) {
  const { contact } = content;
  const rows: [LucideIcon, string][] = [
    [Phone, contact.phone],
    [Smartphone, contact.mobile],
    [Mail, contact.email],
    [Globe, contact.website.replace(/^https?:\/\//i, '')],
    [MapPin, contact.address],
  ];
  return (
    <ul className="grid gap-[1.1cqw]">
      {rows
        .filter(([, value]) => value)
        .map(([Icon, value]) => (
          <li
            key={value}
            className="flex min-w-0 items-center gap-[1.4cqw] text-[2.75cqw] leading-tight"
          >
            <Icon
              className={cn('size-[3cqw] shrink-0', light ? 'text-white/85' : 'text-(--accent)')}
              aria-hidden="true"
            />
            <span className="truncate">{value}</span>
          </li>
        ))}
    </ul>
  );
}

function Name({ content, labels, className }: BusinessCardViewProps & { className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="truncate text-[5.6cqw] leading-[1.1] font-bold tracking-[-0.01em]">
        {content.person.fullName || <span className="opacity-40">{labels.namePlaceholder}</span>}
      </p>
      {content.person.jobTitle && (
        <p className="mt-[0.8cqw] truncate text-[3.1cqw] font-semibold text-(--accent)">
          {content.person.jobTitle}
        </p>
      )}
    </div>
  );
}

function Company({ content, labels, light }: BusinessCardViewProps & { light?: boolean }) {
  return (
    <div className="min-w-0">
      <p className={cn('truncate text-[3.3cqw] leading-tight font-bold', light && 'text-inherit')}>
        {content.company.name || <span className="opacity-50">{labels.companyPlaceholder}</span>}
      </p>
      {content.company.tagline && (
        <p className="truncate text-[2.3cqw] leading-tight opacity-80">{content.company.tagline}</p>
      )}
    </div>
  );
}

function Front(props: BusinessCardViewProps) {
  const { template, content, logo } = props;
  if (template === 'modern') {
    return (
      <div className="flex h-full">
        <div className="flex w-[36%] flex-col items-center justify-center gap-[2.4cqw] bg-(--accent) px-[3cqw] text-center text-(--on-accent)">
          {logo && (
            <span className="grid h-[13cqw] w-[26cqw] place-items-center rounded-[1.6cqw] bg-white p-[1.4cqw]">
              <Logo src={logo} className="max-h-full max-w-full" />
            </span>
          )}
          <Company {...props} light />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[3.4cqw] px-[5cqw]">
          <Name {...props} />
          <span className="h-[0.5cqw] w-[12cqw] rounded-full bg-(--accent)" />
          <Contacts content={content} />
        </div>
      </div>
    );
  }
  if (template === 'minimal') {
    return (
      <div className="flex h-full flex-col justify-between p-[6cqw] pb-[5cqw]">
        <div className="flex items-start justify-between gap-[3cqw]">
          <Name {...props} />
          <Logo src={logo} className="h-[9cqw] max-w-[26cqw] shrink-0" />
        </div>
        <div className="flex items-end justify-between gap-[3cqw]">
          <Contacts content={content} />
          <span className="mb-[0.6cqw] h-[0.5cqw] w-[10cqw] shrink-0 rounded-full bg-(--accent)" />
        </div>
      </div>
    );
  }
  // Classique : liseré de couleur, logo et société en tête, identité, coordonnées.
  return (
    <div className="flex h-full">
      <span className="w-[2.4cqw] shrink-0 bg-(--accent)" />
      <div className="flex min-w-0 flex-1 flex-col justify-between p-[5.5cqw] pb-[5cqw]">
        <div className="flex items-center gap-[2.5cqw]">
          <Logo src={logo} className="h-[8cqw] max-w-[22cqw]" />
          <Company {...props} />
        </div>
        <Name {...props} />
        <Contacts content={content} />
      </div>
    </div>
  );
}

function Back(props: BusinessCardViewProps) {
  const { template, content, logo } = props;
  const qr = businessCardQrValue(content);
  const minimal = template === 'minimal';
  return (
    <div
      className={cn(
        'flex h-full items-center gap-[5cqw] px-[7cqw]',
        minimal ? 'bg-white text-[#0b1220]' : 'bg-(--accent) text-(--on-accent)',
        qr ? 'justify-between' : 'justify-center text-center',
      )}
    >
      <div className={cn('flex min-w-0 flex-col gap-[2.4cqw]', !qr && 'items-center')}>
        {logo && (
          <span
            className={cn(
              'grid h-[15cqw] w-[34cqw] place-items-center rounded-[1.8cqw] p-[1.6cqw]',
              minimal ? 'bg-transparent' : 'bg-white',
              qr ? 'place-items-start' : '',
            )}
          >
            <Logo src={logo} className="max-h-full max-w-full" />
          </span>
        )}
        <Company {...props} light={!minimal} />
        {content.backNote && (
          <p className="line-clamp-2 text-[2.6cqw] leading-snug opacity-85">{content.backNote}</p>
        )}
      </div>
      {qr && (
        <div className="shrink-0 rounded-[1.6cqw] bg-white p-[1.2cqw] ring-[0.3cqw] ring-black/5">
          <QrCode value={qr} className="block size-[24cqw]" />
        </div>
      )}
    </div>
  );
}

/**
 * Carte de visite au format 85 × 55 mm, recto ou verso. Mesures relatives à la largeur de la
 * carte (cqw) : même rendu à l'écran et à l'impression. Les champs vides n'apparaissent pas.
 */
export function BusinessCardView(props: BusinessCardViewProps) {
  const accent = BADGE_PATTERNS.color.test(props.content.accentColor)
    ? props.content.accentColor
    : '#1d4ed8';
  const style = { '--accent': accent, '--on-accent': readableTextOn(accent) } as CSSProperties;
  return (
    <div className={cn('@container w-full', props.className)}>
      <div
        style={style}
        className={cn(
          'relative aspect-[85/55] w-full overflow-hidden bg-white font-sans text-[#0b1220] select-none',
          props.variant !== 'print' && 'rounded-[3cqw] shadow-[0_0_0_1px_rgb(15_23_42/0.08)]',
        )}
      >
        {props.side === 'front' ? <Front {...props} /> : <Back {...props} />}
        {props.watermark && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden"
          >
            <span className="-rotate-[16deg] rounded-[1cqw] border-[0.5cqw] border-[#94a3b8]/55 px-[3cqw] py-[0.6cqw] text-[9cqw] font-extrabold tracking-[0.2em] text-[#94a3b8]/50 uppercase">
              {props.watermark}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
