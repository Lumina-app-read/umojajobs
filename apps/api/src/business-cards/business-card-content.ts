import {
  BADGE_PATTERNS,
  BUSINESS_CARD_LIMITS,
  BUSINESS_CARD_QR,
  type BusinessCardContent,
  type BusinessCardQr,
  emptyBusinessCardContent,
} from '@opportinities/shared';
import { asObject, type ContentIssue, fieldReader } from '../studio/content-fields';

/**
 * Contenu d'une carte de visite reçu du navigateur : champs nettoyés et bornés, formats
 * contrôlés (téléphones, email, site, couleur), champs inconnus ignorés.
 */
export function normalizeBusinessCard(input: unknown): {
  content: BusinessCardContent;
  issues: ContentIssue[];
} {
  const issues: ContentIssue[] = [];
  const { text, pattern } = fieldReader(issues);
  const raw = asObject(input);
  const person = asObject(raw.person);
  const company = asObject(raw.company);
  const contact = asObject(raw.contact);
  const S = BUSINESS_CARD_LIMITS.shortText;

  const qr = raw.qr ?? 'vcard';
  if (!(BUSINESS_CARD_QR as readonly unknown[]).includes(qr))
    issues.push({ field: 'qr', rule: 'isIn' });
  const accentColor =
    (typeof raw.accentColor === 'string' ? raw.accentColor.trim().slice(0, 20) : '') || '#1d4ed8';
  if (!BADGE_PATTERNS.color.test(accentColor))
    issues.push({ field: 'accentColor', rule: 'matches' });

  const content: BusinessCardContent = {
    person: {
      fullName: text(person.fullName, 'person.fullName', S),
      jobTitle: text(person.jobTitle, 'person.jobTitle', S),
    },
    company: {
      name: text(company.name, 'company.name', S),
      tagline: text(company.tagline, 'company.tagline', S),
    },
    contact: {
      phone: pattern(contact.phone, 'contact.phone', BADGE_PATTERNS.phone, 25),
      mobile: pattern(contact.mobile, 'contact.mobile', BADGE_PATTERNS.phone, 25),
      email: pattern(contact.email, 'contact.email', BADGE_PATTERNS.email, S),
      website: pattern(contact.website, 'contact.website', BADGE_PATTERNS.website, 120),
      address: text(contact.address, 'contact.address', BUSINESS_CARD_LIMITS.addressMax),
    },
    backNote: text(raw.backNote, 'backNote', BUSINESS_CARD_LIMITS.backNoteMax),
    qr: (BUSINESS_CARD_QR as readonly unknown[]).includes(qr) ? (qr as BusinessCardQr) : 'vcard',
    accentColor: accentColor.toLowerCase(),
  };
  return { content, issues };
}

/** Contenu enregistré relu : champs connus seulement, valeurs manquantes complétées. */
export function readBusinessCardContent(stored: unknown): BusinessCardContent {
  const empty = emptyBusinessCardContent();
  const raw = asObject(stored);
  const pick = <T extends object>(base: T, source: Record<string, unknown>): T =>
    Object.fromEntries(
      Object.entries(base).map(([key, value]) => [
        key,
        typeof source[key] === typeof value ? source[key] : value,
      ]),
    ) as T;
  return {
    ...pick(empty, raw),
    person: pick(empty.person, asObject(raw.person)),
    company: pick(empty.company, asObject(raw.company)),
    contact: pick(empty.contact, asObject(raw.contact)),
  };
}
