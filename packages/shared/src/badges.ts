import { type Locale } from './locales';

/**
 * Badge professionnel : carte au format ISO/CEI 7810 ID-1 (celui des cartes bancaires),
 * horizontale, recto seul (code QR de vérification compris). Chaque utilisateur crée ses badges.
 */
export const BADGE_CARD_MM = { width: 85.6, height: 54 } as const;

export const BADGE_TEMPLATES = ['corporate', 'modern', 'minimal'] as const;
export type BadgeTemplate = (typeof BADGE_TEMPLATES)[number];
export const DEFAULT_BADGE_TEMPLATE: BadgeTemplate = 'corporate';

/**
 * Catégorie du titulaire, imprimée en bande de couleur en bas du recto : personnel de la
 * société (vert), contractant ou prestataire (orange), visiteur (rouge).
 */
export const BADGE_CATEGORIES = ['staff', 'contractor', 'visitor'] as const;
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number];
export const DEFAULT_BADGE_CATEGORY: BadgeCategory = 'staff';
/** Couleur fixe de chaque bande (texte blanc, gras, en capitales). */
export const BADGE_CATEGORY_COLORS: Record<BadgeCategory, string> = {
  staff: '#15803d',
  contractor: '#ea580c',
  visitor: '#dc2626',
};

/** Images d'un badge : photo du titulaire, logo principal et logo secondaire (partenaire, label). */
export const BADGE_IMAGE_SLOTS = ['photo', 'logo', 'secondaryLogo'] as const;
export type BadgeImageSlot = (typeof BADGE_IMAGE_SLOTS)[number];

export const BADGE_LIMITS = {
  badgesMax: 20,
  titleMax: 120,
  /** Champs courts : nom, poste, service, matricule, contacts. */
  shortText: 80,
  imageMaxBytes: 5 * 1024 * 1024,
  imageTypes: ['image/jpeg', 'image/png', 'image/webp'],
  /** Photo enregistrée : portrait 3:4, recadrée par l'utilisateur. */
  photo: { width: 600, height: 800 },
  /** Logo enregistré : proportions et transparence conservées, dans ce cadre. */
  logo: { width: 800, height: 400 },
} as const;

/** Formats vérifiés des deux côtés (navigateur et API). */
export const BADGE_PATTERNS = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  phone: /^\+?[0-9 ().-]{6,25}$/,
  website: /^https?:\/\/[^\s]+\.[^\s]+$/i,
  color: /^#[0-9a-f]{6}$/i,
  date: /^\d{4}-\d{2}-\d{2}$/,
} as const;

/** Couleurs proposées (la couleur reste libre). */
export const BADGE_COLORS = [
  '#1d4ed8',
  '#0f172a',
  '#047857',
  '#b91c1c',
  '#7c3aed',
  '#c2410c',
] as const;
export const DEFAULT_BADGE_COLOR = BADGE_COLORS[0];

export interface BadgeContent {
  company: {
    name: string;
    tagline: string;
  };
  holder: {
    fullName: string;
    jobTitle: string;
    department: string;
    employeeId: string;
  };
  /** Personnel, contractant ou visiteur : couleur et texte de la bande du recto. */
  category: BadgeCategory;
  /** Fin de validité « AAAA-MM-JJ », ou chaîne vide. */
  validUntil: string;
  accentColor: string;
  /** La photo figure-t-elle sur la page de vérification publique ? */
  showPhotoOnVerification: boolean;
}

export function emptyBadgeContent(): BadgeContent {
  return {
    company: { name: '', tagline: '' },
    holder: { fullName: '', jobTitle: '', department: '', employeeId: '' },
    category: DEFAULT_BADGE_CATEGORY,
    validUntil: '',
    accentColor: DEFAULT_BADGE_COLOR,
    showPhotoOnVerification: true,
  };
}

/** Version de chaque image (change à chaque remplacement) ; null si absente. */
export type BadgeImages = Record<BadgeImageSlot, { version: string } | null>;

export interface BadgeSummary {
  id: string;
  title: string;
  templateKey: BadgeTemplate;
  language: Locale;
  holderName: string;
  companyName: string;
  hasPhoto: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Version de la déclaration d'autorisation acceptée avant chaque export (conservée). */
export const BADGE_DECLARATION_VERSION = '2026-12-07';

export type BadgeExportStatus = 'pending' | 'ready' | 'failed';

/**
 * Format d'impression : « card » = une page au format exact de la carte (imprimantes à cartes
 * PVC) ; « a4 » = le badge à taille réelle au centre d'une feuille A4, avec traits de coupe.
 */
export const BADGE_PRINT_FORMATS = ['card', 'a4'] as const;
export type BadgePrintFormat = (typeof BADGE_PRINT_FORMATS)[number];

export interface BadgeExportSummary {
  id: string;
  status: BadgeExportStatus;
  format: BadgePrintFormat;
  /** Vrai si l'export a déclenché le paiement (faux pour un ré-export gratuit). */
  charged: boolean;
  sizeBytes: number | null;
  createdAt: string;
}

export interface BadgeResponse extends BadgeSummary {
  content: BadgeContent;
  images: BadgeImages;
  /** Chemin de la page de vérification (sans langue), encodé dans le code QR du verso. */
  verificationPath: string;
  version: number;
  /** Révocation définitive (la page de vérification l'indique) ; null si actif. */
  revokedAt: string | null;
  /** Au moins un export abouti : le badge est émis et la page de vérification répond. */
  issued: boolean;
  exports: BadgeExportSummary[];
  /** Prix d'un export en crédits ; null tant que l'administration ne l'a pas fixé. */
  cost: number | null;
  balance: number;
  /** Fin de la période de ré-exports gratuits ouverte par le dernier paiement. */
  coveredUntil: string | null;
  reexportWindowDays: number;
}

export interface BadgeExportInput {
  idempotencyKey: string;
  format: BadgePrintFormat;
  /** L'utilisateur certifie être autorisé à utiliser le nom et le logo de la société. */
  declarationAccepted: true;
}

export interface BadgeExportResponse {
  id: string;
  status: BadgeExportStatus;
  badge: BadgeResponse;
}

/** Données de la page d'impression, lues par Chromium avec un jeton signé (aucune session). */
export interface BadgeRenderData {
  language: Locale;
  format: BadgePrintFormat;
  templateKey: BadgeTemplate;
  content: BadgeContent;
  /** Images en data URI (la page d'impression n'a pas accès au stockage privé). */
  images: Partial<Record<BadgeImageSlot, string>>;
  verificationUrl: string;
}

export type BadgeVerificationStatus = 'valid' | 'expired' | 'revoked';

/** Page publique de vérification (code QR) : le strict nécessaire pour reconnaître le titulaire. */
export interface BadgeVerification {
  status: BadgeVerificationStatus;
  holderName: string;
  jobTitle: string;
  companyName: string;
  category: BadgeCategory;
  validUntil: string;
  /** Date du premier export abouti. */
  issuedAt: string;
  revokedAt: string | null;
  /** La photo est servie seulement si le titulaire l'a choisi et que le badge n'est pas révoqué. */
  hasPhoto: boolean;
}

export interface BadgeCreateInput {
  title: string;
  language?: Locale;
}

export interface BadgeUpdateInput {
  version: number;
  title?: string;
  language?: Locale;
  templateKey?: BadgeTemplate;
  content?: BadgeContent;
}

/**
 * Couleur du texte posé sur une couleur de fond : blanc sur fond foncé, encre foncée sur fond
 * clair (luminance relative WCAG), pour que le badge reste lisible quelle que soit la couleur.
 */
export function readableTextOn(hex: string): '#ffffff' | '#0b1220' {
  if (!BADGE_PATTERNS.color.test(hex)) return '#ffffff';
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // Contraste avec le blanc ≥ contraste avec l'encre : texte blanc.
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.06 ? '#ffffff' : '#0b1220';
}
