import { describe, expect, it } from 'vitest';
import { charactersFor, fitText } from './fit-text';

describe('ajustement des textes du badge à une ligne', () => {
  it('laisse intact un texte qui tient', () => {
    expect(fitText('Exploitation', 20)).toBe('Exploitation');
    expect(fitText('  Responsable   des opérations ', 40)).toBe('Responsable des opérations');
  });

  it('abrège d’abord les premiers mots, jamais le dernier', () => {
    expect(fitText('Responsable des opérations', 20)).toBe('Resp. des opérations');
    expect(fitText('Directeur administratif et financier', 26)).toBe('Dir. admin. et financier');
    // Sigle d'usage : seul remplacement permis pour la fin du texte.
    expect(fitText('Direction des Ressources Humaines', 18)).toBe('Direction des RH');
  });

  it('retire ensuite les premiers mots pour garder la fin lisible', () => {
    expect(fitText('Responsable des opérations', 16)).toBe('des opérations');
    expect(fitText('Responsable des opérations', 12)).toBe('opérations');
    expect(fitText('Maintenance industrielle et fournisseurs', 26)).toBe('fournisseurs');
    // Dernier mot seul trop long : rendu entier (l'affichage le termine par « … »).
    expect(fitText('Coordination logistique', 8)).toBe('logistique');
  });

  it('calcule la place disponible d’après la largeur de la colonne', () => {
    expect(charactersFor(26.9)).toBe(18);
    expect(charactersFor(21.5)).toBe(14);
  });
});
