/**
 * Ajustement d'un texte à une ligne du badge : plutôt qu'un retour à la ligne, les mots sont
 * abrégés comme on le fait sur les cartes professionnelles (« Responsable des opérations »
 * devient « Resp. des opérations », puis « des opérations »). Le calcul repose sur un nombre de caractères : les tailles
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

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Le texte tient-il en `max` caractères ? */
const fits = (text: string, max: number) => [...text].length <= max;

/**
 * Le dernier mot porte le sens (« des opérations ») : il n'est jamais abrégé ni coupé, sauf par
 * un sigle d'usage (« Ressources Humaines » devient « RH »). Ordre : abréviations d'usage des
 * premiers mots, puis retrait des premiers mots jusqu'à ce que la fin du texte tienne.
 */
export function fitText(input: string, max: number): string {
  let text = tidy(input);
  if (fits(text, max)) return text;

  // 1. Abréviations d'usage, une à une, dans l'ordre de la liste (les plus parlantes d'abord).
  for (const [pattern, short] of COMMON) {
    if (fits(text, max)) return text;
    const acronym = short === short.toUpperCase() && !short.endsWith('.');
    const current = text;
    text = tidy(
      current.replace(pattern, (match, offset: number) => {
        // Le dernier mot reste entier, sauf remplacement par un sigle.
        if (offset + match.length >= current.length && !acronym) return match;
        // Casse conservée : « opérations » devient « opér. », « Opérations » devient « Opér. ».
        return match[0] === match[0]?.toLowerCase() && !acronym ? short.toLowerCase() : short;
      }),
    );
  }
  if (fits(text, max)) return text;

  // 2. Premiers mots retirés : « Resp. des opérations » devient « des opérations ».
  const words = text.split(' ');
  while (words.length > 1 && !fits(words.join(' '), max)) words.shift();
  // Jamais de ligne commençant par une conjonction (« et administration »).
  while (words.length > 1 && /^(et|and|&)$/iu.test(words[0]!)) words.shift();
  // Dernier mot seul trop long : l'affichage le termine par des points de suspension.
  return words.join(' ');
}

/**
 * Nombre de caractères tenant dans une colonne de valeur du badge, pour un texte de 2,6 % de la
 * largeur de la carte (largeur moyenne d'un caractère de Plus Jakarta Sans, avec marge : 0,56 em ; au-delà, l'affichage coupe la
 * ligne par des points de suspension, jamais sur deux lignes).
 */
export const charactersFor = (widthCqw: number, fontCqw = 2.6) =>
  Math.floor(widthCqw / (fontCqw * 0.56));
