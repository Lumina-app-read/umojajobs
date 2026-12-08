import { type Locale } from './locales';

/**
 * Carte de visite professionnelle : format standard 85 × 55 mm, horizontale, recto et verso.
 * Recto : identité et coordonnées ; verso : logo, slogan et code QR (fiche contact ou site).
 */
export const BUSINESS_CARD_MM = { width: 85, height: 55 } as const;

/** Flèche (panneau à pointe), Vague (courbes), Bande (bande en bas), Bordure (bord foncé à encoche). */
export const BUSINESS_CARD_TEMPLATES = ['arrow', 'wave', 'band', 'edge'] as const;
export type BusinessCardTemplate = (typeof BUSINESS_CARD_TEMPLATES)[number];
export const DEFAULT_BUSINESS_CARD_TEMPLATE: BusinessCardTemplate = 'arrow';

/** Contenu du code QR du verso : fiche contact (vCard), adresse du site, ou aucun. */
export const BUSINESS_CARD_QR = ['vcard', 'website', 'none'] as const;
export type BusinessCardQr = (typeof BUSINESS_CARD_QR)[number];

export const BUSINESS_CARD_LIMITS = {
  cardsMax: 20,
  titleMax: 120,
  shortText: 80,
  addressMax: 160,
  backNoteMax: 120,
  logoMaxBytes: 5 * 1024 * 1024,
  logo: { width: 800, height: 400 },
} as const;

export interface BusinessCardContent {
  person: { fullName: string; jobTitle: string };
  company: { name: string; tagline: string };
  contact: {
    phone: string;
    mobile: string;
    email: string;
    website: string;
    address: string;
  };
  /** Courte phrase du verso (services, slogan). */
  backNote: string;
  qr: BusinessCardQr;
  accentColor: string;
}

export function emptyBusinessCardContent(): BusinessCardContent {
  return {
    person: { fullName: '', jobTitle: '' },
    company: { name: '', tagline: '' },
    contact: { phone: '', mobile: '', email: '', website: '', address: '' },
    backNote: '',
    qr: 'vcard',
    accentColor: '#1d4ed8',
  };
}

export interface BusinessCardSummary {
  id: string;
  title: string;
  templateKey: BusinessCardTemplate;
  language: Locale;
  personName: string;
  companyName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessCardResponse extends BusinessCardSummary {
  content: BusinessCardContent;
  /** Version du logo (change à chaque remplacement) ; null sans logo. */
  logo: { version: string } | null;
  version: number;
}

export interface BusinessCardCreateInput {
  title: string;
  language?: Locale;
}

export interface BusinessCardUpdateInput {
  version: number;
  title?: string;
  language?: Locale;
  templateKey?: BusinessCardTemplate;
  content?: BusinessCardContent;
}

/** Échappement d'une valeur vCard 3.0 (virgules, points-virgules, retours à la ligne). */
const vcardText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');

/**
 * Fiche contact (vCard 3.0) du code QR : le téléphone qui la lit propose d'enregistrer le
 * contact. Seuls les champs remplis y figurent.
 */
export function businessCardVcard(content: BusinessCardContent): string {
  const { person, company, contact } = content;
  const parts = person.fullName.trim().split(/\s+/);
  const last = parts.length > 1 ? parts.slice(1).join(' ') : '';
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${vcardText(last)};${vcardText(parts[0] ?? '')};;;`,
    `FN:${vcardText(person.fullName.trim())}`,
    company.name && `ORG:${vcardText(company.name)}`,
    person.jobTitle && `TITLE:${vcardText(person.jobTitle)}`,
    contact.phone && `TEL;TYPE=WORK,VOICE:${contact.phone}`,
    contact.mobile && `TEL;TYPE=CELL:${contact.mobile}`,
    contact.email && `EMAIL;TYPE=WORK:${contact.email}`,
    contact.website && `URL:${contact.website}`,
    contact.address && `ADR;TYPE=WORK:;;${vcardText(contact.address)};;;;`,
    'END:VCARD',
  ];
  return lines.filter(Boolean).join('\r\n');
}
