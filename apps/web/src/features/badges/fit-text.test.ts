import { describe, expect, it } from 'vitest';
import { fitText, textWidth } from './fit-text';

/** Largeur des colonnes de valeur (% de la carte) : Entreprise, Moderne. */
const CORPORATE = 26.9;
const MODERN = 21.5;

describe('ajustement des textes du badge à une ligne', () => {
  it('laisse intact un texte qui tient, à la taille normale', () => {
    expect(fitText('Exploitation', CORPORATE)).toEqual({ text: 'Exploitation', fontCqw: 2.6 });
    expect(fitText('  Responsable   des opérations ', 60).text).toBe('Responsable des opérations');
  });

  it('réduit légèrement la taille plutôt que de couper un texte presque assez court', () => {
    const fitted = fitText('Opérateur des engins', CORPORATE);
    expect(fitted.text).toBe('Opérateur des engins');
    expect(fitted.fontCqw).toBeLessThan(2.6);
    expect(textWidth(fitted.text, fitted.fontCqw)).toBeLessThanOrEqual(CORPORATE);
  });

  it('garde le mot principal quand le complément ne tient pas', () => {
    expect(fitText('Opérateur des engins', MODERN).text).toBe('Opérateur');
    expect(fitText('Conducteur de travaux publics', MODERN).text).toBe('Conducteur');
  });

  it('abrège un titre générique, puis garde la fin plutôt que le titre seul', () => {
    expect(fitText('Responsable des opérations', CORPORATE).text).toBe('Resp. des opérations');
    expect(fitText('Responsable des opérations logistiques', MODERN).text).not.toBe('Responsable');
    expect(fitText('Direction des Ressources Humaines', MODERN).text).toBe('Direction des RH');
  });

  it('jamais de ligne commençant par « et », jamais de mot coupé', () => {
    const department = fitText('Ressources humaines et administration générale', 20).text;
    expect(department).not.toMatch(/^et /u);
    expect(department.endsWith('générale')).toBe(true);
    const word = fitText('Coordination', 8);
    expect(word.text).toBe('Coordination');
    expect(word.fontCqw).toBe(2.3);
  });
});
