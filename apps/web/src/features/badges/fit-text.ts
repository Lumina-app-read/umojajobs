/**
 * Ajustement d'un texte à une ligne du badge : plutôt qu'un retour à la ligne, les mots sont
 * abrégés comme on le fait sur les cartes professionnelles (« Responsable des opérations »
 * devient « Resp. des opérations »). Le calcul repose sur un nombre de caractères : les tailles
 * du badge sont relatives à sa largeur, donc la place disponible est la même à l'écran et à
 * l'impression.
 */

/** Abréviations d'usage (français et anglais), essayées avant toute coupe générique. */
const COMMON: [RegExp, string][] = [
  [/\bressources humaines\b/giu, 'RH'],
  [/\bhuman resources\b/giu, 'HR'],
  [/\bresponsable\b/giu, 'Resp.'],
  [/\bdirect(?:eur|rice)\b/giu, 'Dir.'],
  [/\bdirector\b/giu, 'Dir.'],
  [/\bdépartement\b/giu, 'Dépt'],
  [/\bdepartment\b/giu, 'Dept'],
  [/\badministrati(?:on|f|ve)\b/giu, 'Admin.'],
  [/\badjoint(?:e)?\b/giu, 'Adj.'],
  [/\bassistant(?:e)?\b/giu, 'Asst.'],
  [/\bgénéral(?:e)?\b/giu, 'Gén.'],
  [/\bgeneral\b/giu, 'Gen.'],
  [/\bingénieur(?:e)?\b/giu, 'Ing.'],
  [/\bengineer\b/giu, 'Eng.'],
  [/\bmanager\b/giu, 'Mgr'],
  [/\bcomptabilité\b/giu, 'Compta.'],
  [/\bcommercial(?:e)?\b/giu, 'Comm.'],
  [/\bcommunication\b/giu, 'Comm.'],
  [/\binformatique\b/giu, 'Info.'],
  [/\btechnique\b/giu, 'Tech.'],
  [/\btechnician\b/giu, 'Tech.'],
  [/\bopérations\b/giu, 'Opér.'],
  [/\boperations\b/giu, 'Ops'],
  [/\bsupérieur(?:e)?\b/giu, 'Sup.'],
  [/\bsenior\b/giu, 'Sr'],
];

/** Mots courts jamais abrégés (articles, prépositions). */
const KEEP = new Set([
  'de',
  'des',
  'du',
  'la',
  'le',
  'les',
  'et',
  'en',
  'au',
  'aux',
  'of',
  'and',
  'the',
  'for',
  'à',
]);

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Le texte tient-il en `max` caractères ? */
const fits = (text: string, max: number) => [...text].length <= max;

export function fitText(input: string, max: number): string {
  let text = tidy(input);
  if (fits(text, max)) return text;

  // 1. Abréviations d'usage, une à une, dans l'ordre de la liste (les plus parlantes d'abord).
  for (const [pattern, short] of COMMON) {
    if (fits(text, max)) return text;
    pattern.lastIndex = 0;
    if (pattern.test(text)) {
      pattern.lastIndex = 0;
      // Casse conservée : « opérations » devient « opér. », « Opérations » devient « Opér. ».
      text = tidy(
        text.replace(pattern, (match) =>
          match[0] === match[0]?.toLowerCase() && short !== short.toUpperCase()
            ? short.toLowerCase()
            : short,
        ),
      );
    }
  }
  if (fits(text, max)) return text;

  // 2. Coupe générique : le mot le plus long (hors mots courts et déjà abrégés) garde ses
  //    quatre premières lettres et un point, jusqu'à ce que le texte tienne.
  for (;;) {
    const words = text.split(' ');
    let longest = -1;
    for (const [index, word] of words.entries()) {
      const plain = word.replace(/[.,;:]$/u, '');
      if (KEEP.has(plain.toLowerCase()) || word.endsWith('.') || [...plain].length <= 5) continue;
      if (longest < 0 || [...word].length > [...words[longest]!].length) longest = index;
    }
    if (longest < 0) break;
    words[longest] = `${[...words[longest]!].slice(0, 4).join('')}.`;
    text = words.join(' ');
    if (fits(text, max)) return text;
  }
  // 3. Dernier recours (mots tous déjà courts) : la ligne est coupée par l'affichage (…).
  return text;
}

/**
 * Nombre de caractères tenant dans une colonne de valeur du badge, pour un texte de 2,6 % de la
 * largeur de la carte (largeur moyenne d'un caractère de Plus Jakarta Sans : 0,5 em ; au-delà, l'affichage coupe la
 * ligne par des points de suspension, jamais sur deux lignes).
 */
export const charactersFor = (widthCqw: number, fontCqw = 2.6) =>
  Math.floor(widthCqw / (fontCqw * 0.5));
