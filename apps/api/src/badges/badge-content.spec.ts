import { emptyBadgeContent } from '@opportinities/shared';
import { normalizeBadge, readBadgeContent } from './badge-content';

describe('contenu des badges', () => {
  it('nettoie les champs, ignore les champs inconnus et garde la couleur par défaut', () => {
    const { content, issues } = normalizeBadge({
      holder: { fullName: '  Awa\u0000 Diallo  ', inconnu: 'x' },
      company: { name: 'Logistique Ouest' },
      pirate: true,
    });
    expect(issues).toEqual([]);
    expect(content.holder.fullName).toBe('Awa Diallo');
    expect(content.company.name).toBe('Logistique Ouest');
    expect(content.accentColor).toBe('#1d4ed8');
    expect(content.showPhotoOnVerification).toBe(true);
    expect(content).not.toHaveProperty('pirate');
  });

  it('refuse les dates impossibles, les couleurs et les liens non web', () => {
    const fields = (input: object) => normalizeBadge(input).issues.map((issue) => issue.field);
    expect(fields({ validUntil: '2027-02-29' })).toEqual(['validUntil']);
    expect(fields({ validUntil: '2028-02-29' })).toEqual([]);
    expect(fields({ accentColor: 'rgb(0,0,0)' })).toEqual(['accentColor']);
    expect(fields({ company: { website: 'javascript:alert(1)' } })).toEqual(['company.website']);
    expect(fields({ showPhotoOnVerification: 'oui' })).toEqual(['showPhotoOnVerification']);
    expect(fields({ category: 'directeur' })).toEqual(['category']);
    expect(normalizeBadge({ category: 'visitor' }).content.category).toBe('visitor');
    expect(normalizeBadge({}).content.category).toBe('staff');
  });

  it('complète un contenu enregistré incomplet', () => {
    expect(readBadgeContent({ holder: { fullName: 'Awa' } })).toEqual({
      ...emptyBadgeContent(),
      holder: { ...emptyBadgeContent().holder, fullName: 'Awa' },
    });
  });
});
