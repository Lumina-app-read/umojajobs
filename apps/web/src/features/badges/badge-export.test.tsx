import { type BadgeResponse, emptyBadgeContent } from '@opportinities/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/render';
import { BadgeExportButton, BadgeExports, RevokeBadgeButton } from './badge-export';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation-mock')).navigationMock);

function badge(overrides: Partial<BadgeResponse> = {}): BadgeResponse {
  return {
    id: '01a2505d-78e6-74d4-8ef9-75dee154a9d7',
    title: 'Badge Awa',
    templateKey: 'corporate',
    language: 'fr',
    holderName: 'Awa Diallo',
    companyName: 'Logistique Ouest SA',
    hasPhoto: false,
    createdAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:00:00.000Z',
    content: emptyBadgeContent(),
    images: { photo: null, logo: null, secondaryLogo: null },
    verificationPath: '/verify/badge/abcdefghijklmnopqrstuvwxyz012345',
    version: 3,
    revokedAt: null,
    issued: false,
    exports: [],
    cost: 12,
    balance: 50,
    coveredUntil: null,
    reexportWindowDays: 7,
    ...overrides,
  };
}

describe('export du badge', () => {
  afterEach(() => vi.restoreAllMocks());

  it('affiche le prix et le solde, et exige la déclaration avant d’exporter', async () => {
    const user = userEvent.setup();
    renderWithIntl(<BadgeExportButton badge={badge()} ready onExported={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Exporter en PDF' }));
    expect(screen.getByText('12 crédits')).toBeInTheDocument();
    expect(screen.getByText('Votre solde : 50 crédits')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Exporter (12 crédits)' });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /Je certifie être autorisé/ }));
    expect(submit).toBeEnabled();
    // Deux formats d'impression, la carte par défaut.
    expect(screen.getByRole('radio', { name: /^Carte/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: /Feuille A4/ }));
    expect(screen.getByRole('radio', { name: /Feuille A4/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('reste fermé sans prix fixé ou avec un solde insuffisant', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithIntl(
      <BadgeExportButton badge={badge({ cost: null })} ready onExported={vi.fn()} />,
    );
    await user.click(screen.getByRole('button', { name: 'Exporter en PDF' }));
    expect(screen.getByText(/son prix n’a pas été fixé/)).toBeInTheDocument();
    unmount();

    renderWithIntl(<BadgeExportButton badge={badge({ balance: 5 })} ready onExported={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Exporter en PDF' }));
    await user.click(screen.getByRole('checkbox', { name: /Je certifie être autorisé/ }));
    expect(screen.getByText('Votre solde ne suffit pas pour cet export.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exporter (12 crédits)' })).toBeDisabled();
  });

  it('propose le ré-export gratuit pendant la période ouverte', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <BadgeExportButton
        badge={badge({ coveredUntil: '2026-12-14T10:00:00.000Z', balance: 0 })}
        ready
        onExported={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Exporter en PDF' }));
    expect(screen.getByText(/aucun crédit ne sera débité/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exporter gratuitement' })).toBeInTheDocument();
  });

  it('attend que tout soit enregistré, et ferme l’export d’un badge révoqué', () => {
    const { unmount } = renderWithIntl(
      <BadgeExportButton badge={badge()} ready={false} onExported={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Exporter en PDF' })).toBeDisabled();
    unmount();
    renderWithIntl(
      <BadgeExportButton
        badge={badge({ revokedAt: '2026-12-07T11:00:00.000Z' })}
        ready
        onExported={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Exporter en PDF' })).toBeDisabled();
  });

  it('historique : statut, téléchargement et lien de vérification une fois émis', () => {
    renderWithIntl(
      <BadgeExports
        siteUrl="https://umojajobs.example"
        badge={badge({
          issued: true,
          exports: [
            {
              id: 'e1',
              status: 'ready',
              format: 'card',
              charged: true,
              sizeBytes: 1000,
              createdAt: '2026-12-07T10:05:00.000Z',
            },
          ],
        })}
      />,
    );
    expect(screen.getByText('Émis')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir la page de vérification' })).toHaveAttribute(
      'href',
      'https://umojajobs.example/verify/badge/abcdefghijklmnopqrstuvwxyz012345',
    );
  });

  it('la révocation n’est proposée que pour un badge émis et actif', () => {
    const { unmount } = renderWithIntl(<RevokeBadgeButton badge={badge()} onRevoked={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Révoquer' })).toBeNull();
    unmount();
    renderWithIntl(<RevokeBadgeButton badge={badge({ issued: true })} onRevoked={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Révoquer' })).toBeInTheDocument();
  });
});
