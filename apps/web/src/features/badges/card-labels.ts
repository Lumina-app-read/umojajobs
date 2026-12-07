import 'server-only';
import { type Locale } from '@opportinities/shared';
import { getTranslations } from 'next-intl/server';

/** Mentions imprimées sur le badge, dans une langue donnée. */
export interface BadgeLabels {
  employeeId: string;
  department: string;
  validUntil: string;
  holderContact: string;
  companyContact: string;
  scan: string;
  createdOn: string;
  defaultNotice: string;
  photoMissing: string;
  logoMissing: string;
  namePlaceholder: string;
  companyPlaceholder: string;
}

export async function badgeLabels(locale: Locale): Promise<BadgeLabels> {
  const t = await getTranslations({ locale, namespace: 'badges.card' });
  return {
    employeeId: t('employeeId'),
    department: t('department'),
    validUntil: t('validUntil'),
    holderContact: t('holderContact'),
    companyContact: t('companyContact'),
    scan: t('scan'),
    createdOn: t('createdOn'),
    defaultNotice: t('defaultNotice'),
    photoMissing: t('photoMissing'),
    logoMissing: t('logoMissing'),
    namePlaceholder: t('namePlaceholder'),
    companyPlaceholder: t('companyPlaceholder'),
  };
}
