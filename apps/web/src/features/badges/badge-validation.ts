import { BADGE_LIMITS, BADGE_PATTERNS, type BadgeContent } from '@opportinities/shared';

export type BadgeIssue = 'email' | 'phone' | 'website' | 'date' | 'maxLength';

/**
 * Contrôles du navigateur, identiques à ceux de l'API : le badge n'est enregistré que si tous
 * les champs remplis ont un format valide (un champ vide est toujours accepté).
 */
export function validateBadge(content: BadgeContent): Record<string, BadgeIssue> {
  const issues: Record<string, BadgeIssue> = {};
  const check = (path: string, value: string, issue: BadgeIssue, pattern: RegExp) => {
    if (value.trim() && !pattern.test(value.trim())) issues[path] = issue;
  };
  const length = (path: string, value: string, max: number) => {
    if (value.trim().length > max) issues[path] = 'maxLength';
  };
  const { company, holder } = content;
  const S = BADGE_LIMITS.shortText;

  for (const [path, value] of [
    ['company.name', company.name],
    ['company.tagline', company.tagline],
    ['holder.fullName', holder.fullName],
    ['holder.jobTitle', holder.jobTitle],
    ['holder.department', holder.department],
  ] as const) {
    length(path, value, S);
  }
  length('holder.employeeId', holder.employeeId, 40);
  length('company.address', company.address, BADGE_LIMITS.addressMax);
  length('returnNotice', content.returnNotice, BADGE_LIMITS.noticeMax);
  check('company.phone', company.phone, 'phone', BADGE_PATTERNS.phone);
  check('holder.phone', holder.phone, 'phone', BADGE_PATTERNS.phone);
  check('company.email', company.email, 'email', BADGE_PATTERNS.email);
  check('holder.email', holder.email, 'email', BADGE_PATTERNS.email);
  check('company.website', company.website, 'website', BADGE_PATTERNS.website);
  check('validUntil', content.validUntil, 'date', BADGE_PATTERNS.date);
  return issues;
}
