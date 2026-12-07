import { emptyBadgeContent, readableTextOn } from '@opportinities/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BadgeCard, type BadgeCardProps } from './badge-card';
import { validateBadge } from './badge-validation';
import { type BadgeLabels } from './card-labels';
import { cropRect, normalizeCrop, panCrop } from './crop';

const LABELS: BadgeLabels = {
  fullName: 'Nom et post-nom',
  jobTitle: 'Fonction',
  category: { staff: 'STAFF', contractor: 'CONTRACTOR', visitor: 'VISITOR' },
  employeeId: 'Matricule',
  department: 'Service',
  validUntil: 'Valide jusqu’au',
  holderContact: 'Contact du titulaire',
  companyContact: 'Société',
  scan: 'Scannez pour vérifier ce badge',
  createdOn: 'Badge créé sur Umoja Jobs',
  defaultNotice: 'Ce badge est personnel.',
  photoMissing: 'Photo',
  logoMissing: 'Logo',
  namePlaceholder: 'Nom du titulaire',
  companyPlaceholder: 'Nom de la société',
};

function props(overrides: Partial<BadgeCardProps> = {}): BadgeCardProps {
  const content = emptyBadgeContent();
  content.company.name = 'Logistique Ouest SA';
  content.company.phone = '+221 33 800 00 00';
  content.company.website = 'https://logistique-ouest.example';
  content.holder.fullName = 'Awa Diallo';
  content.holder.jobTitle = 'Responsable des opérations';
  content.holder.employeeId = 'LO-2041';
  content.validUntil = '2027-12-31';
  return {
    side: 'front',
    template: 'corporate',
    language: 'fr',
    content,
    labels: LABELS,
    images: {},
    verificationUrl: 'https://umojajobs.example/verify/badge/abc',
    ...overrides,
  };
}

describe('badge : rendu recto et verso', () => {
  it.each(['corporate', 'modern', 'minimal'] as const)(
    'modèle %s : identité au recto, champs vides absents',
    (template) => {
      render(<BadgeCard {...props({ template })} />);
      expect(screen.getByText('Awa Diallo')).toBeInTheDocument();
      expect(screen.getByText('Responsable des opérations')).toBeInTheDocument();
      expect(screen.getByText('LO-2041')).toBeInTheDocument();
      expect(screen.getByText('31 déc. 2027')).toBeInTheDocument();
      // Service non renseigné : son libellé n'apparaît pas.
      expect(screen.queryByText('Service')).toBeNull();
      expect(screen.getByLabelText('Photo')).toBeInTheDocument();
    },
  );

  it('recto en deux colonnes : libellé puis information, dans l’ordre officiel', () => {
    const { container } = render(<BadgeCard {...props()} />);
    const labels = [...container.querySelectorAll('dt')].map((cell) => cell.textContent);
    const values = [...container.querySelectorAll('dd')].map((cell) => cell.textContent);
    expect(labels).toEqual(['Nom et post-nom', 'Fonction', 'Matricule', 'Valide jusqu’au']);
    expect(values).toEqual(['Awa Diallo', 'Responsable des opérations', 'LO-2041', '31 déc. 2027']);
    // Libellés en capitales et suivis de points de conduite.
    expect(container.querySelector('dt')?.className).toContain('uppercase');
    expect(container.querySelector('dt .border-dotted')).not.toBeNull();
  });

  it.each([
    ['staff', 'STAFF', 'rgb(21, 128, 61)'],
    ['contractor', 'CONTRACTOR', 'rgb(234, 88, 12)'],
    ['visitor', 'VISITOR', 'rgb(220, 38, 38)'],
  ] as const)('bande %s : texte %s sur fond de sa couleur', (category, text, color) => {
    const base = props();
    render(<BadgeCard {...base} content={{ ...base.content, category }} />);
    const band = screen.getByText(text);
    expect(band).toHaveStyle({ backgroundColor: color });
  });

  it('verso : code QR, contacts, message par défaut et mention de la plateforme', () => {
    const { container } = render(<BadgeCard {...props({ side: 'back' })} />);
    expect(container.querySelector('svg path[d^="M"]')).not.toBeNull();
    expect(screen.getByText('Scannez pour vérifier ce badge')).toBeInTheDocument();
    expect(screen.getByText('logistique-ouest.example')).toBeInTheDocument();
    expect(screen.getByText('Ce badge est personnel.')).toBeInTheDocument();
    expect(screen.getByText('Badge créé sur Umoja Jobs')).toBeInTheDocument();
    expect(screen.queryByText('Contact du titulaire')).toBeNull();
  });

  it('affiche la date dans la langue du badge et les images fournies', () => {
    const { container } = render(
      <BadgeCard
        {...props({ language: 'en', images: { photo: '/photo.jpg', logo: '/logo.png' } })}
      />,
    );
    expect(screen.getByText('Dec 31, 2027')).toBeInTheDocument();
    expect(container.querySelector('img[src="/photo.jpg"]')).not.toBeNull();
    expect(container.querySelector('img[src="/logo.png"]')).not.toBeNull();
    expect(container.querySelector('[lang="en"]')).not.toBeNull();
  });

  it('aperçu avec filigrane ; impression sans filigrane ni arrondi', () => {
    const { container, unmount } = render(<BadgeCard {...props({ watermark: 'Aperçu' })} />);
    expect(screen.getByText('Aperçu')).toBeInTheDocument();
    expect(container.querySelector('[lang]')?.className).toContain('rounded-');
    unmount();
    const printed = render(<BadgeCard {...props({ variant: 'print' })} />);
    expect(screen.queryByText('Aperçu')).toBeNull();
    expect(printed.container.querySelector('[lang]')?.className).not.toContain('rounded-');
  });

  it('choisit un texte lisible sur la couleur principale', () => {
    expect(readableTextOn('#1d4ed8')).toBe('#ffffff');
    expect(readableTextOn('#0f172a')).toBe('#ffffff');
    expect(readableTextOn('#fde047')).toBe('#0b1220');
    expect(readableTextOn('#ffffff')).toBe('#0b1220');
  });
});

describe('badge : contrôles du formulaire', () => {
  it('accepte un badge vide et signale les formats invalides', () => {
    expect(validateBadge(emptyBadgeContent())).toEqual({});
    const content = emptyBadgeContent();
    content.holder.email = 'awa@';
    content.company.phone = 'abc';
    content.company.website = 'www.exemple.com';
    content.holder.fullName = 'x'.repeat(81);
    expect(validateBadge(content)).toEqual({
      'holder.email': 'email',
      'company.phone': 'phone',
      'company.website': 'website',
      'holder.fullName': 'maxLength',
    });
  });
});

describe('cadrage de la photo (portrait 3:4)', () => {
  const ratio = 3 / 4;

  it('couvre le cadre sans bord vide, centré par défaut', () => {
    // Photo paysage 1200 × 900 : la zone 3:4 la plus grande fait 675 × 900.
    expect(cropRect(1200, 900, ratio, { zoom: 1, centerX: 0.5, centerY: 0.5 })).toEqual({
      x: 262.5,
      y: 0,
      width: 675,
      height: 900,
    });
  });

  it('zoome sans sortir de l’image et borne le déplacement', () => {
    const zoomed = cropRect(1200, 900, ratio, { zoom: 2, centerX: 0.5, centerY: 0.5 });
    expect(zoomed.width).toBeCloseTo(337.5);
    const edge = cropRect(1200, 900, ratio, { zoom: 1, centerX: 0, centerY: 0 });
    expect(edge.x).toBe(0);
    expect(normalizeCrop(1200, 900, ratio, { zoom: 9, centerX: 2, centerY: -1 }).zoom).toBe(4);
  });

  it('suit le doigt : glisser vers la droite montre la partie gauche', () => {
    const start = { zoom: 1, centerX: 0.5, centerY: 0.5 };
    const moved = panCrop(1200, 900, ratio, start, 60, 0, 240);
    expect(moved.centerX).toBeLessThan(0.5);
    expect(moved.centerY).toBe(0.5);
  });
});
