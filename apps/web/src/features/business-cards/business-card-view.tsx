import {
  BADGE_PATTERNS,
  type BusinessCardContent,
  type BusinessCardTemplate,
  businessCardVcard,
  readableTextOn,
} from '@opportinities/shared';
import { Globe, House, Mail, MapPin, Phone, type LucideIcon } from 'lucide-react';
import { type CSSProperties, type ReactNode } from 'react';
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

/** Repère du dessin : 100 × 64,7 (proportions 85 × 55 mm), étiré sur toute la carte. */
const H = 64.7;

function Logo({ src, className }: { src?: string; className?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- image privée servie par l'API
  return <img src={src} alt="" className={cn('object-contain', className)} />;
}

function Art({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox={`0 0 100 ${H}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const website = (value: string) => value.replace(/^https?:\/\//i, '').replace(/\/$/, '');

/** Coordonnées regroupées comme sur une carte imprimée : téléphones, en ligne, adresse. */
function contactGroups(content: BusinessCardContent): { icon: LucideIcon; lines: string[] }[] {
  const { contact } = content;
  return [
    { icon: Phone, lines: [contact.phone, contact.mobile] },
    { icon: Mail, lines: [contact.email, website(contact.website)] },
    { icon: House, lines: [contact.address] },
  ]
    .map((group) => ({ ...group, lines: group.lines.filter(Boolean) }))
    .filter((group) => group.lines.length > 0);
}

/** Nom de la société et activité, en capitales espacées. */
function Brand({ content, labels, tone }: BusinessCardViewProps & { tone: 'accent' | 'light' }) {
  return (
    <div className="min-w-0 text-center">
      <p
        className={cn(
          'line-clamp-2 text-[4.6cqw] leading-[1.05] font-extrabold tracking-[0.02em] uppercase',
          tone === 'accent' ? 'text-(--accent)' : 'text-(--on-accent)',
        )}
      >
        {content.company.name || <span className="opacity-50">{labels.companyPlaceholder}</span>}
      </p>
      {content.company.tagline && (
        <p
          className={cn(
            'mt-[0.8cqw] truncate text-[1.9cqw] font-semibold tracking-[0.28em] uppercase',
            tone === 'accent' ? 'text-(--accent)' : 'text-(--on-accent)',
          )}
        >
          {content.company.tagline}
        </p>
      )}
    </div>
  );
}

// --- Flèche : panneau blanc à pointe, effet de feuilles superposées --------------------------

function ArrowFront(props: BusinessCardViewProps) {
  const { content, logo, labels } = props;
  return (
    <>
      <Art>
        <rect width="100" height={H} fill="var(--accent)" />
        <polygon
          points={`0,0 41,0 54,${H / 2} 41,${H} 0,${H}`}
          fill="var(--accent-soft)"
          opacity="0.55"
        />
        <polygon points={`0,0 37.5,0 50.5,${H / 2} 37.5,${H} 0,${H}`} fill="#ffffff" />
        <polyline
          points={`37.5,0 50.5,${H / 2} 37.5,${H}`}
          fill="none"
          stroke="#0b1220"
          strokeOpacity="0.08"
          strokeWidth="0.8"
        />
      </Art>
      <div className="absolute inset-y-0 left-0 flex w-[42%] flex-col items-center justify-center gap-[2.4cqw] px-[4cqw]">
        {logo && <Logo src={logo} className="h-[13cqw] max-w-[30cqw]" />}
        <Brand {...props} tone="accent" />
      </div>
      <div className="absolute inset-y-0 right-0 flex w-[44%] flex-col justify-center gap-[3.6cqw] pr-[4.5cqw] text-(--on-accent)">
        <div className="min-w-0">
          <p className="truncate text-[4.4cqw] leading-tight font-extrabold tracking-[0.03em] uppercase">
            {content.person.fullName || (
              <span className="opacity-60">{labels.namePlaceholder}</span>
            )}
          </p>
          {content.person.jobTitle && (
            <p className="mt-[0.5cqw] truncate text-[2.2cqw] font-medium tracking-[0.12em] opacity-90">
              {content.person.jobTitle}
            </p>
          )}
        </div>
        <ul className="grid gap-[2.4cqw]">
          {contactGroups(content).map(({ icon: Icon, lines }) => (
            <li key={lines.join()} className="flex min-w-0 items-center gap-[2cqw]">
              <span className="grid size-[4.6cqw] shrink-0 place-items-center rounded-[0.9cqw] bg-white text-(--accent)">
                <Icon className="size-[2.8cqw]" strokeWidth={2.4} aria-hidden="true" />
              </span>
              <span className="grid min-w-0 text-[2.15cqw] leading-[1.25]">
                {lines.map((line) => (
                  <span key={line} className="truncate">
                    {line}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function ArrowBack(props: BusinessCardViewProps) {
  const { content, logo } = props;
  const qr = businessCardQrValue(content);
  return (
    <>
      <Art>
        <rect width="100" height={H} fill="var(--accent)" />
        {qr && (
          <>
            <polygon
              points={`100,0 58,0 45,${H / 2} 58,${H} 100,${H}`}
              fill="var(--accent-soft)"
              opacity="0.55"
            />
            <polygon points={`100,0 61.5,0 48.5,${H / 2} 61.5,${H} 100,${H}`} fill="#ffffff" />
            <polyline
              points={`61.5,0 48.5,${H / 2} 61.5,${H}`}
              fill="none"
              stroke="#0b1220"
              strokeOpacity="0.08"
              strokeWidth="0.8"
            />
          </>
        )}
      </Art>
      <div
        className={cn(
          'absolute inset-y-0 left-0 flex flex-col items-center justify-center gap-[2.6cqw] px-[5cqw]',
          qr ? 'w-[50%]' : 'w-full',
        )}
      >
        {logo && (
          <span className="grid h-[15cqw] w-[30cqw] place-items-center rounded-[2cqw] bg-white p-[1.6cqw]">
            <Logo src={logo} className="max-h-full max-w-full" />
          </span>
        )}
        <Brand {...props} tone="light" />
        {content.backNote && (
          <p className="line-clamp-2 text-center text-[2.2cqw] leading-snug text-(--on-accent) opacity-85">
            {content.backNote}
          </p>
        )}
      </div>
      {qr && (
        <div className="absolute inset-y-0 right-0 grid w-[36%] place-items-center">
          <QrCode value={qr} color="var(--qr)" className="block size-[22cqw]" />
        </div>
      )}
    </>
  );
}

// --- Vague : courbes de la couleur principale et de sa nuance claire ---------------------------

function WaveFront(props: BusinessCardViewProps) {
  const { content, labels } = props;
  const qr = businessCardQrValue(content);
  const rows: { icon: LucideIcon; value: string }[] = [
    { icon: MapPin, value: content.contact.address },
    { icon: Globe, value: website(content.contact.website) },
    { icon: Mail, value: content.contact.email },
    {
      icon: Phone,
      value: [content.contact.phone, content.contact.mobile].filter(Boolean).join(' · '),
    },
  ];
  return (
    <>
      <Art>
        <rect width="100" height={H} fill="#ffffff" />
        <path d={`M74,0 Q92,26 70,${H} L100,${H} L100,0 Z`} fill="var(--accent)" />
        <path d={`M66,0 Q86,30 58,${H} L63,${H} Q90,30 71,0 Z`} fill="var(--accent-soft)" />
        <path d={`M61,0 Q80,30 51,${H} L54.5,${H} Q83.5,30 64.5,0 Z`} fill="var(--accent)" />
      </Art>
      {qr && (
        <div className="absolute top-[4.5cqw] right-[4.5cqw] rounded-[0.8cqw] bg-white p-[0.6cqw]">
          <QrCode value={qr} color="var(--qr)" className="block size-[12cqw]" />
        </div>
      )}
      <div className="absolute inset-y-0 left-0 flex w-[60%] flex-col justify-center gap-[4cqw] pl-[7cqw]">
        <div className="min-w-0">
          <p className="truncate text-[5cqw] leading-tight font-extrabold tracking-[0.02em] text-(--accent) uppercase">
            {content.person.fullName || (
              <span className="opacity-40">{labels.namePlaceholder}</span>
            )}
          </p>
          {content.person.jobTitle && (
            <p className="mt-[0.4cqw] truncate text-[2.6cqw] font-medium tracking-[0.14em] text-(--accent-soft) lowercase">
              {content.person.jobTitle}
            </p>
          )}
        </div>
        <ul className="grid gap-[1.8cqw]">
          {rows
            .filter((row) => row.value)
            .map(({ icon: Icon, value }) => (
              <li key={value} className="flex min-w-0 items-center gap-[2.2cqw]">
                <span className="grid size-[4.2cqw] shrink-0 place-items-center rounded-full bg-(--accent) text-(--on-accent)">
                  <Icon className="size-[2.4cqw]" strokeWidth={2.4} aria-hidden="true" />
                </span>
                <span className="truncate text-[2.3cqw] text-[#1f2937]">{value}</span>
              </li>
            ))}
        </ul>
      </div>
    </>
  );
}

function WaveBack(props: BusinessCardViewProps) {
  const { content, logo } = props;
  return (
    <>
      <Art>
        <rect width="100" height={H} fill="#ffffff" />
        <path d={`M30,0 Q6,34 30,${H} L0,${H} L0,0 Z`} fill="var(--accent)" />
        <path d={`M36,0 Q11,34 39,${H} L34,${H} Q7,34 31,0 Z`} fill="var(--accent-soft)" />
        <path d={`M40.5,0 Q15,34 45,${H} L41.5,${H} Q11.5,34 37,0 Z`} fill="var(--accent)" />
      </Art>
      <div className="absolute inset-y-0 right-0 flex w-[56%] flex-col items-center justify-center gap-[2.4cqw] pr-[5cqw]">
        {logo && <Logo src={logo} className="h-[14cqw] max-w-[32cqw]" />}
        <Brand {...props} tone="accent" />
        {content.backNote && (
          <p className="line-clamp-2 text-center text-[2.2cqw] leading-snug text-[#475569]">
            {content.backNote}
          </p>
        )}
      </div>
    </>
  );
}

// --- Bande : fond blanc, bande dégradée en bas avec coupe en biais -----------------------------

const INK = '#0b1220';

function Identity({ content, labels }: BusinessCardViewProps) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[4.6cqw] leading-tight font-extrabold tracking-[0.04em] text-[#1f2937] uppercase">
        {content.person.fullName || <span className="opacity-40">{labels.namePlaceholder}</span>}
      </p>
      {content.person.jobTitle && (
        <p className="mt-[0.4cqw] truncate text-[2.3cqw] font-medium tracking-[0.12em] text-[#475569]">
          {content.person.jobTitle}
        </p>
      )}
    </div>
  );
}

function BrandBlock(props: BusinessCardViewProps & { logoClass: string }) {
  const { content, logo, labels, logoClass } = props;
  return (
    <div className="flex min-w-0 flex-col items-center gap-[1.6cqw] text-center">
      {logo && <Logo src={logo} className={logoClass} />}
      <p className="line-clamp-2 text-[4.6cqw] leading-[1.05] font-extrabold text-[#1f2937] uppercase">
        {content.company.name || <span className="opacity-40">{labels.companyPlaceholder}</span>}
      </p>
      {content.company.tagline && (
        <p className="-mt-[0.8cqw] max-w-full truncate text-[1.9cqw] font-medium tracking-[0.26em] text-[#475569] uppercase">
          {content.company.tagline}
        </p>
      )}
    </div>
  );
}

function BandGradient() {
  return (
    <defs>
      <linearGradient id="bc-band" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="var(--accent)" />
        <stop offset="1" stopColor="var(--accent-soft)" />
      </linearGradient>
    </defs>
  );
}

function BandFront(props: BusinessCardViewProps) {
  const { content } = props;
  const rows: { icon: LucideIcon; value: string }[] = [
    { icon: Phone, value: content.contact.phone },
    { icon: Phone, value: content.contact.mobile },
    { icon: Mail, value: content.contact.email },
    { icon: Globe, value: website(content.contact.website) },
  ];
  return (
    <>
      <Art>
        <BandGradient />
        <rect width="100" height={H} fill="#ffffff" />
        <polygon points={`0,49 65,49 71,56.5 0,56.5`} fill="url(#bc-band)" />
        <polygon points={`68.5,49 100,49 100,56.5 74.5,56.5`} fill="var(--accent)" />
      </Art>
      <div className="absolute top-[8cqw] left-[7cqw] w-[52%]">
        <Identity {...props} />
        <ul className="mt-[3.6cqw] grid gap-[1.5cqw]">
          {rows
            .filter((row) => row.value)
            .map(({ icon: Icon, value }) => (
              <li key={value} className="flex min-w-0 items-center gap-[2cqw]">
                <span className="grid size-[3.8cqw] shrink-0 place-items-center rounded-[0.6cqw] bg-(--accent) text-(--on-accent)">
                  <Icon className="size-[2.3cqw]" strokeWidth={2.4} aria-hidden="true" />
                </span>
                <span className="truncate text-[2.3cqw] text-[#1f2937]">{value}</span>
              </li>
            ))}
        </ul>
      </div>
      <div className="absolute top-[8cqw] right-[5cqw] flex h-[38cqw] w-[36%] items-center justify-center">
        <BrandBlock {...props} logoClass="h-[10cqw] max-w-[30cqw]" />
      </div>
      <div className="absolute top-[75.7%] left-[7cqw] flex h-[11.6%] w-[56%] items-center gap-[1.8cqw] text-(--on-accent)">
        {content.contact.address && (
          <>
            <span className="grid size-[3.4cqw] shrink-0 place-items-center rounded-[0.5cqw] bg-white text-(--accent)">
              <MapPin className="size-[2.2cqw]" strokeWidth={2.4} aria-hidden="true" />
            </span>
            <span className="truncate text-[2.2cqw]">{content.contact.address}</span>
          </>
        )}
      </div>
      <div className="absolute top-[75.7%] right-[5cqw] flex h-[11.6%] w-[24%] items-center justify-end text-(--on-accent)">
        <span className="truncate text-[2.2cqw] font-medium">{content.backNote}</span>
      </div>
    </>
  );
}

function BandBack(props: BusinessCardViewProps) {
  const { content } = props;
  const qr = businessCardQrValue(content);
  return (
    <>
      <Art>
        <BandGradient />
        <rect width="100" height={H} fill="#ffffff" />
        <polygon points={`0,49 100,49 100,56.5 0,56.5`} fill="url(#bc-band)" />
        <polygon points={`18,49 29,49 23,56.5 12,56.5`} fill="#ffffff" opacity="0.18" />
        <polygon points={`71,49 82,49 88,56.5 77,56.5`} fill="#ffffff" opacity="0.18" />
      </Art>
      <div
        className={cn(
          'absolute top-[6cqw] flex h-[44cqw] items-center justify-center',
          qr ? 'left-[6cqw] w-[58%]' : 'inset-x-[8cqw]',
        )}
      >
        <BrandBlock {...props} logoClass="h-[12cqw] max-w-[34cqw]" />
      </div>
      {qr && (
        <div className="absolute top-[6cqw] right-[7cqw] flex h-[44cqw] items-center">
          <QrCode value={qr} color="var(--qr)" className="block size-[19cqw]" />
        </div>
      )}
      <div className="absolute inset-x-[10cqw] top-[75.7%] flex h-[11.6%] items-center justify-center">
        <span className="truncate text-[2.5cqw] font-semibold tracking-[0.12em] text-(--on-accent)">
          {website(content.contact.website) || content.backNote}
        </span>
      </div>
    </>
  );
}

// --- Bordure : bord foncé à encoche portant les icônes, bandes croisées en bas -----------------

function EdgeFront(props: BusinessCardViewProps) {
  const { content } = props;
  const qr = businessCardQrValue(content);
  const rows: { icon: LucideIcon; value: string }[] = [
    {
      icon: Phone,
      value: [content.contact.phone, content.contact.mobile].filter(Boolean).join(' · '),
    },
    { icon: Globe, value: website(content.contact.website) },
    { icon: Mail, value: content.contact.email },
    { icon: MapPin, value: content.contact.address },
  ].filter((row) => row.value);
  return (
    <>
      <Art>
        <rect width="100" height={H} fill="#ffffff" />
        <path
          d={`M0,0 H6 V12 Q6,14 8,14 H9.5 Q11.5,14 11.5,16 V49 Q11.5,51 9.5,51 H6 V${H} H0 Z`}
          fill={INK}
        />
        <polygon points={`6,${H} 6,53 62,53 57,${H}`} fill="var(--accent)" />
        <polygon points={`70,48 100,48 100,52 67,52`} fill={INK} />
        <polygon points={`65.5,55 100,55 100,${H} 61.5,${H}`} fill="var(--accent)" />
      </Art>
      <div className="absolute top-[7cqw] left-[17cqw] w-[44%]">
        <Identity {...props} />
        <ul className="mt-[4.5cqw] grid gap-[1.8cqw]">
          {rows.map(({ icon: Icon, value }) => (
            <li key={value} className="relative flex min-h-[3cqw] items-center">
              <Icon
                className="absolute -left-[12.6cqw] size-[2.8cqw] text-(--accent-soft)"
                strokeWidth={2.4}
                aria-hidden="true"
              />
              <span className="truncate text-[2.3cqw] leading-[1.1] text-[#1f2937]">{value}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="absolute top-[5cqw] right-[5cqw] flex w-[32%] flex-col items-center gap-[2.4cqw]">
        <BrandBlock {...props} logoClass="h-[9cqw] max-w-[26cqw]" />
        {qr && <QrCode value={qr} color={INK} className="block size-[11cqw]" />}
      </div>
    </>
  );
}

function EdgeBack(props: BusinessCardViewProps) {
  const { content } = props;
  return (
    <>
      <Art>
        <rect width="100" height={H} fill="#ffffff" />
        <polygon points={`0,46 27,46 32,51 0,51`} fill={INK} />
        <polygon points={`100,46 73,46 68,51 100,51`} fill={INK} />
        <rect y="56" width="100" height={H - 56} fill="var(--accent)" />
      </Art>
      <div className="absolute inset-x-[10cqw] top-[6cqw] flex h-[38cqw] items-center justify-center">
        <BrandBlock {...props} logoClass="h-[13cqw] max-w-[34cqw]" />
      </div>
      <div className="absolute inset-x-[30cqw] top-[72%] flex h-[13%] items-center justify-center">
        <span className="truncate text-[2.4cqw] font-medium text-[#1f2937]">
          {website(content.contact.website) || content.backNote}
        </span>
      </div>
    </>
  );
}

const FACES: Record<
  BusinessCardTemplate,
  Record<BusinessCardSide, (props: BusinessCardViewProps) => ReactNode>
> = {
  arrow: { front: ArrowFront, back: ArrowBack },
  wave: { front: WaveFront, back: WaveBack },
  band: { front: BandFront, back: BandBack },
  edge: { front: EdgeFront, back: EdgeBack },
};

/**
 * Carte de visite au format 85 × 55 mm, recto ou verso. Formes en SVG et mesures relatives à
 * la largeur (cqw) : même rendu à l'écran et à l'impression. Les champs vides n'apparaissent pas.
 */
export function BusinessCardView(props: BusinessCardViewProps) {
  const accent = BADGE_PATTERNS.color.test(props.content.accentColor)
    ? props.content.accentColor
    : '#1d4ed8';
  const onAccent = readableTextOn(accent);
  const style = {
    '--accent': accent,
    '--on-accent': onAccent,
    // Nuance claire de la couleur principale (bandes, effet de profondeur).
    '--accent-soft': `color-mix(in srgb, ${accent} 55%, #ffffff)`,
    // Code QR : couleur principale si elle est assez foncée pour être lue, sinon encre.
    '--qr': onAccent === '#ffffff' ? accent : '#0b1220',
  } as CSSProperties;
  const Face = (FACES[props.template] ?? FACES.arrow)[props.side];
  return (
    <div className={cn('@container w-full', props.className)}>
      <div
        style={style}
        className={cn(
          'relative aspect-[85/55] w-full overflow-hidden bg-white font-sans text-[#0b1220] select-none',
          props.variant !== 'print' && 'rounded-[2.4cqw] shadow-[0_0_0_1px_rgb(15_23_42/0.08)]',
        )}
      >
        <Face {...props} />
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
