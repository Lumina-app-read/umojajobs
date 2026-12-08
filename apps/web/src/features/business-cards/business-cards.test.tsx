import { businessCardVcard, emptyBusinessCardContent } from '@opportinities/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { validateBusinessCard } from './business-card-editor';
import { businessCardQrValue, BusinessCardView } from './business-card-view';
vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation-mock')).navigationMock);

function content() {
  const value = emptyBusinessCardContent();
  value.person = { fullName: 'Awa Diallo', jobTitle: 'Responsable des opérations' };
  value.company = { name: 'Logistique Ouest SA', tagline: 'Transport, entreposage' };
  value.contact = {
    phone: '+221 33 800 00 00',
    mobile: '',
    email: 'awa@logistique-ouest.example',
    website: 'https://logistique-ouest.example',
    address: 'Route de Rufisque; Dakar',
  };
  return value;
}
const labels = { namePlaceholder: 'Votre nom', companyPlaceholder: 'Nom de la société' };

describe('carte de visite', () => {
  it('fiche contact du code QR : champs remplis seulement, caractères échappés', () => {
    const vcard = businessCardVcard(content());
    expect(vcard.split('\r\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Diallo;Awa;;;',
      'FN:Awa Diallo',
      'ORG:Logistique Ouest SA',
      'TITLE:Responsable des opérations',
      'TEL;TYPE=WORK,VOICE:+221 33 800 00 00',
      'EMAIL;TYPE=WORK:awa@logistique-ouest.example',
      'URL:https://logistique-ouest.example',
      'ADR;TYPE=WORK:;;Route de Rufisque\\; Dakar;;;;',
      'END:VCARD',
    ]);
  });

  it('choix du code QR : fiche contact, site, ou aucun', () => {
    const value = content();
    expect(businessCardQrValue(value)).toContain('BEGIN:VCARD');
    expect(businessCardQrValue({ ...value, qr: 'website' })).toBe(
      'https://logistique-ouest.example',
    );
    expect(businessCardQrValue({ ...value, qr: 'none' })).toBeNull();
    expect(
      businessCardQrValue({ ...value, qr: 'website', contact: { ...value.contact, website: '' } }),
    ).toBeNull();
  });

  it.each(['arrow', 'wave', 'band', 'edge'] as const)(
    'modèle %s : recto avec identité et coordonnées',
    (template) => {
      render(
        <BusinessCardView side="front" template={template} content={content()} labels={labels} />,
      );
      expect(screen.getByText('Awa Diallo')).toBeInTheDocument();
      expect(screen.getByText('+221 33 800 00 00')).toBeInTheDocument();
      expect(screen.getByText('logistique-ouest.example')).toBeInTheDocument();
    },
  );

  it('verso : code QR présent ou absent selon le choix', () => {
    const { container, unmount } = render(
      <BusinessCardView side="back" template="arrow" content={content()} labels={labels} />,
    );
    expect(container.querySelector('svg path')).not.toBeNull();
    unmount();
    const none = render(
      <BusinessCardView
        side="back"
        template="arrow"
        content={{ ...content(), qr: 'none' }}
        labels={labels}
      />,
    );
    expect(none.container.querySelector('svg path')).toBeNull();
  });

  it('contrôles : formats invalides signalés, carte vide acceptée', () => {
    expect(validateBusinessCard(emptyBusinessCardContent())).toEqual({});
    const value = content();
    value.contact.email = 'awa@';
    value.contact.mobile = 'abc';
    value.contact.website = 'www.exemple.com';
    expect(validateBusinessCard(value)).toEqual({
      'contact.email': 'email',
      'contact.mobile': 'phone',
      'contact.website': 'website',
    });
  });
});
