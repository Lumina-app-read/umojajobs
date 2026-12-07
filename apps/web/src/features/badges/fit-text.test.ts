import { describe, expect, it } from 'vitest';
import { charactersFor, fitText } from './fit-text';

describe('ajustement des textes du badge à une ligne', () => {
  it('laisse intact un texte qui tient', () => {
    expect(fitText('Exploitation', 20)).toBe('Exploitation');
    expect(fitText('  Responsable   des opérations ', 40)).toBe('Responsable des opérations');
  });

  it('abrège d’abord avec les abréviations d’usage', () => {
    expect(fitText('Responsable des opérations', 20)).toBe('Resp. des opérations');
    expect(fitText('Responsable des opérations', 15)).toBe('Resp. des opér.');
    expect(fitText('Direction des Ressources Humaines', 18)).toBe('Direction des RH');
    expect(fitText('Directeur administratif et financier', 26)).toBe('Dir. admin. et financier');
  });

  it('coupe ensuite les mots les plus longs, jamais les petits mots', () => {
    expect(fitText('Maintenance industrielle et fournisseurs', 26)).toBe(
      'Maintenance indu. et four.',
    );
    const result = fitText('Coordination logistique régionale', 18);
    expect([...result].length).toBeLessThanOrEqual(18);
    expect(result.startsWith('Coor')).toBe(true);
  });

  it('calcule la place disponible d’après la largeur de la colonne', () => {
    expect(charactersFor(26.9)).toBe(20);
    expect(charactersFor(21.5)).toBe(16);
  });
});
