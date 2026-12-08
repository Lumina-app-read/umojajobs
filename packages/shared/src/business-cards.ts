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

/** Version de la déclaration d'autorisation acceptée avant chaque export (conservée). */
export const BUSINESS_CARD_DECLARATION_VERSION = '2026-12-08';

export type BusinessCardExportStatus = 'pending' | 'ready' | 'failed';

/**
 * Format d'impression : « card » = deux pages au format exact de la carte (recto, verso), pour
 * un imprimeur ; « a4 » = planche A4 de 10 cartes avec traits de coupe, rectos en page 1 et
 * versos en page 2, placés pour une impression recto verso (retournement sur le bord long).
 */
export const BUSINESS_CARD_PRINT_FORMATS = ['card', 'a4'] as const;
export type BusinessCardPrintFormat = (typeof BUSINESS_CARD_PRINT_FORMATS)[number];

/** Planche A4 : 2 colonnes × 5 rangées de cartes 85 × 55 mm. */
export const BUSINESS_CARD_SHEET = { columns: 2, rows: 5 } as const;

export interface BusinessCardExportSummary {
  id: string;
  status: BusinessCardExportStatus;
  format: BusinessCardPrintFormat;
  /** Vrai si l'export a déclenché le paiement (faux pour un ré-export gratuit). */
  charged: boolean;
  sizeBytes: number | null;
  createdAt: string;
}

export interface BusinessCardResponse extends BusinessCardSummary {
  content: BusinessCardContent;
  /** Version du logo (change à chaque remplacement) ; null sans logo. */
  logo: { version: string } | null;
  version: number;
  exports: BusinessCardExportSummary[];
  /** Prix d'un export en crédits ; null tant que l'administration ne l'a pas fixé. */
  cost: number | null;
  balance: number;
  /** Fin de la période de ré-exports gratuits ouverte par le dernier paiement. */
  coveredUntil: string | null;
  reexportWindowDays: number;
}

export interface BusinessCardExportInput {
  idempotencyKey: string;
  format: BusinessCardPrintFormat;
  /** L'utilisateur certifie être autorisé à utiliser le nom et le logo de la société. */
  declarationAccepted: true;
}

export interface BusinessCardExportResponse {
  id: string;
  status: BusinessCardExportStatus;
  card: BusinessCardResponse;
}

/** Données de la page d'impression, lues par Chromium avec un jeton signé (aucune session). */
export interface BusinessCardRenderData {
  language: Locale;
  format: BusinessCardPrintFormat;
  templateKey: BusinessCardTemplate;
  content: BusinessCardContent;
  /** Logo en data URI (la page d'impression n'a pas accès au stockage privé). */
  logo: string | null;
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
