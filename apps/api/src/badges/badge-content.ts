import {
  BADGE_CATEGORIES,
  type BadgeCategory,
  BADGE_LIMITS,
  BADGE_PATTERNS,
  type BadgeContent,
  DEFAULT_BADGE_CATEGORY,
  DEFAULT_BADGE_COLOR,
  emptyBadgeContent,
} from '@opportinities/shared';
import { asObject, type ContentIssue, fieldReader } from '../studio/content-fields';

/** Date réelle (« 2027-02-30 » est refusée). */
function isRealDate(value: string): boolean {
  if (!BADGE_PATTERNS.date.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * Contenu d'un badge reçu du navigateur : chaque champ nettoyé et borné, formats contrôlés
 * (email, téléphone, site, couleur, date), champs inconnus ignorés. Les écarts sont renvoyés
 * pour un refus précis, champ par champ.
 */
export function normalizeBadge(input: unknown): { content: BadgeContent; issues: ContentIssue[] } {
  const issues: ContentIssue[] = [];
  const { text, pattern } = fieldReader(issues);
  const raw = asObject(input);
  const company = asObject(raw.company);
  const holder = asObject(raw.holder);
  const S = BADGE_LIMITS.shortText;

  const validUntil = text(raw.validUntil, 'validUntil', 10);
  if (validUntil && !isRealDate(validUntil)) issues.push({ field: 'validUntil', rule: 'isDate' });

  // Couleur hexadécimale à six chiffres : un seul motif de refus, quelle que soit la valeur.
  const accentColor =
    (typeof raw.accentColor === 'string' ? raw.accentColor.trim().slice(0, 20) : '') ||
    DEFAULT_BADGE_COLOR;
  if (!BADGE_PATTERNS.color.test(accentColor)) {
    issues.push({ field: 'accentColor', rule: 'matches' });
  }

  if (
    raw.showPhotoOnVerification !== undefined &&
    typeof raw.showPhotoOnVerification !== 'boolean'
  ) {
    issues.push({ field: 'showPhotoOnVerification', rule: 'isBoolean' });
  }

  const category = raw.category ?? DEFAULT_BADGE_CATEGORY;
  if (!(BADGE_CATEGORIES as readonly unknown[]).includes(category)) {
    issues.push({ field: 'category', rule: 'isIn' });
  }

  const content: BadgeContent = {
    company: {
      name: text(company.name, 'company.name', S),
      tagline: text(company.tagline, 'company.tagline', S),
      phone: pattern(company.phone, 'company.phone', BADGE_PATTERNS.phone, 25),
      email: pattern(company.email, 'company.email', BADGE_PATTERNS.email, S),
      website: pattern(company.website, 'company.website', BADGE_PATTERNS.website, 120),
      address: text(company.address, 'company.address', BADGE_LIMITS.addressMax),
    },
    holder: {
      fullName: text(holder.fullName, 'holder.fullName', S),
      jobTitle: text(holder.jobTitle, 'holder.jobTitle', S),
      department: text(holder.department, 'holder.department', S),
      employeeId: text(holder.employeeId, 'holder.employeeId', 40),
      phone: pattern(holder.phone, 'holder.phone', BADGE_PATTERNS.phone, 25),
      email: pattern(holder.email, 'holder.email', BADGE_PATTERNS.email, S),
    },
    category: (BADGE_CATEGORIES as readonly unknown[]).includes(category)
      ? (category as BadgeCategory)
      : DEFAULT_BADGE_CATEGORY,
    validUntil,
    accentColor: accentColor.toLowerCase(),
    returnNotice: text(raw.returnNotice, 'returnNotice', BADGE_LIMITS.noticeMax),
    showPhotoOnVerification: raw.showPhotoOnVerification !== false,
  };
  return { content, issues };
}

/** Contenu enregistré (JSON) relu pour la réponse : champs manquants complétés. */
export function readBadgeContent(stored: unknown): BadgeContent {
  const empty = emptyBadgeContent();
  const raw = asObject(stored);
  return {
    ...empty,
    ...raw,
    company: { ...empty.company, ...asObject(raw.company) },
    holder: { ...empty.holder, ...asObject(raw.holder) },
  };
}
