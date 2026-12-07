import { BADGE_LIMITS, BADGE_PATTERNS, type BadgeContent } from '@opportinities/shared';

export type BadgeIssue = 'date' | 'maxLength';

/**
 * Contrôles du navigateur, identiques à ceux de l'API : le badge n'est enregistré que si tous
 * les champs remplis respectent leur longueur et la date son format (un champ vide est accepté).
 */
export function validateBadge(content: BadgeContent): Record<string, BadgeIssue> {
  const issues: Record<string, BadgeIssue> = {};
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
  if (content.validUntil.trim() && !BADGE_PATTERNS.date.test(content.validUntil.trim())) {
    issues.validUntil = 'date';
  }
  return issues;
}
