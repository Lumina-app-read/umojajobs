import { type BusinessCardResponse, emptyBusinessCardContent } from '@opportinities/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { BusinessCardExportButton, BusinessCardExports } from './business-card-export';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation-mock')).navigationMock);

function card(overrides: Partial<BusinessCardResponse> = {}): BusinessCardResponse {
  return {
    id: '01a25446-6e76-76af-9998-03df9db0c2da',
    title: 'Carte Awa',
    templateKey: 'arrow',
    language: 'fr',
    personName: 'Awa Diallo',
    companyName: 'Logistique Ouest SA',
    createdAt: '2026-12-08T10:00:00.000Z',
    updatedAt: '2026-12-08T10:00:00.000Z',
    content: emptyBusinessCardContent(),
    logo: null,
    version: 2,
    exports: [],
    cost: 9,
    balance: 50,
    coveredUntil: null,
    reexportWindowDays: 7,
    ...overrides,
  };
}

describe('export de la carte de visite', () => {
  it('affiche prix et solde, exige la déclaration, propose carte ou planche A4', async () => {
    const user = userEvent.setup();
    renderWithIntl(<BusinessCardExportButton card={card()} ready onExported={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Exporter en PDF' }));
    expect(screen.getByText('Votre solde : 50 crédits')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Exporter (9 crédits)' });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /Je certifie être autorisé/ }));
    expect(submit).toBeEnabled();
    expect(screen.getByRole('radio', { name: /^Carte/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: /Planche A4/ }));
    expect(screen.getByRole('radio', { name: /Planche A4/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('reste fermé sans prix fixé, et attend que tout soit enregistré', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithIntl(
      <BusinessCardExportButton card={card({ cost: null })} ready onExported={vi.fn()} />,
    );
    await user.click(screen.getByRole('button', { name: 'Exporter en PDF' }));
    expect(screen.getByText(/son prix n’a pas été fixé/)).toBeInTheDocument();
    unmount();
    renderWithIntl(<BusinessCardExportButton card={card()} ready={false} onExported={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Exporter en PDF' })).toBeDisabled();
  });

  it('historique : exports prêts à re-télécharger', () => {
    renderWithIntl(
      <BusinessCardExports
        card={card({
          exports: [
            {
              id: 'e1',
              status: 'ready',
              format: 'a4',
              charged: true,
              sizeBytes: 1000,
              createdAt: '2026-12-08T10:05:00.000Z',
            },
          ],
        })}
      />,
    );
    expect(screen.getByText(/Planche A4 de 10 cartes · Payé/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger' })).toBeInTheDocument();
  });
});
