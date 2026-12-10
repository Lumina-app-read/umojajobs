import { getAdminClientMessages, getClientMessages, getWebMessages } from '@opportinities/i18n';
import { describe, expect, it } from 'vitest';

describe('messages envoyés au navigateur', () => {
  it.each(['fr', 'en'] as const)(
    '%s : pages ordinaires sans les textes de l’administration, menu compris',
    (locale) => {
      const admin = getClientMessages(locale).common.admin;
      expect(Object.keys(admin).sort()).toEqual(['badge', 'nav']);
      // Le menu (barre latérale, tiroir) garde tous ses libellés.
      expect(admin.nav).toEqual(getWebMessages(locale).common.admin.nav);
    },
  );

  it.each(['fr', 'en'] as const)('%s : pages d’administration avec tous leurs textes', (locale) => {
    const messages = getAdminClientMessages(locale);
    expect(messages.common).toEqual(getWebMessages(locale).common);
    // Les autres espaces restent ceux des pages ordinaires.
    expect(messages.jobs).toBe(getClientMessages(locale).jobs);
  });
});
