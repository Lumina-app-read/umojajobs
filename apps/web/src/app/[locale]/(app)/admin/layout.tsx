import { getAdminClientMessages, type I18nLocale } from '@opportinities/i18n';
import { PERMISSIONS } from '@opportinities/shared';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import { type ReactNode } from 'react';
import { AppShell } from '@/features/app-shell/app-shell';
import { requirePermission } from '@/lib/auth-guard';

export const metadata: Metadata = { robots: { index: false } };

/**
 * Administration : permission admin.access obligatoire (double authentification déjà exigée).
 * Les textes de l'administration ne partent au navigateur que sur ces pages.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requirePermission(PERMISSIONS.ADMIN_ACCESS);
  const locale = (await getLocale()) as I18nLocale;
  return (
    <NextIntlClientProvider messages={getAdminClientMessages(locale)}>
      <AppShell
        variant="admin"
        user={{
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          theme: user.theme,
          locale: user.locale,
          permissions: user.permissions,
        }}
      >
        {children}
      </AppShell>
    </NextIntlClientProvider>
  );
}
