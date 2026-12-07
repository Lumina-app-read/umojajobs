import 'server-only';
import { type BadgeCategory, type Locale } from '@opportinities/shared';
import { getTranslations } from 'next-intl/server';

/** Mentions imprimées sur le badge, dans une langue donnée. */
export interface BadgeLabels {
  fullName: string;
  jobTitle: string;
  employeeId: string;
  department: string;
  validUntil: string;
  companyContact: string;
  createdOn: string;
  photoMissing: string;
  logoMissing: string;
  namePlaceholder: string;
  companyPlaceholder: string;
  category: Record<BadgeCategory, string>;
}

export async function badgeLabels(locale: Locale): Promise<BadgeLabels> {
  const t = await getTranslations({ locale, namespace: 'badges.card' });
  return {
    fullName: t('fullName'),
    jobTitle: t('jobTitle'),
    employeeId: t('employeeId'),
    department: t('department'),
    validUntil: t('validUntil'),
    companyContact: t('companyContact'),
    createdOn: t('createdOn'),
    photoMissing: t('photoMissing'),
    logoMissing: t('logoMissing'),
    namePlaceholder: t('namePlaceholder'),
    companyPlaceholder: t('companyPlaceholder'),
    category: {
      staff: t('category.staff'),
      contractor: t('category.contractor'),
      visitor: t('category.visitor'),
    },
  };
}
