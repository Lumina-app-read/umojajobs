/**
 * Ajustement d'un texte à une ligne du badge, sans jamais le couper au milieu d'un mot.
 * La largeur est calculée lettre par lettre (Plus Jakarta Sans, graisse 600) : les tailles du
 * badge sont relatives à sa largeur, donc la place disponible est la même à l'écran et à
 * l'impression. Ordre des essais :
 * 1. texte entier, en réduisant légèrement la taille si besoin (2,6 puis jusqu'à 2,3 % de la carte) ;
 * 2. abréviations d'usage des premiers mots (« Resp. des opérations ») ;
 * 3. mot principal seul (« Opérateur des engins » devient « Opérateur ») ;
 * 4. sinon, fin du texte (« Resp. des opérations » devient « des opérations »).
 */

/** Abréviations d'usage (français et anglais). */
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

/** Prépositions qui ouvrent le complément d'une fonction (« Opérateur | des engins »). */
const PREPOSITIONS = new Set([
  'de',
  'des',
  'du',
  'd',
  'en',
  'à',
  'au',
  'aux',
  'chez',
  'pour',
  'of',
  'for',
  'in',
  'at',
]);

/**
 * Largeur des caractères de Plus Jakarta Sans en graisse 600, en em (mesurée dans le
 * navigateur). Caractère absent : largeur d'une lettre large, par prudence.
 */
const WIDTHS: Record<string, number> = {
  ' ': 0.18,
  '.': 0.35,
  ',': 0.33,
  '-': 0.57,
  "'": 0.29,
  '’': 0.29,
  '/': 0.48,
  '&': 0.77,
  '(': 0.35,
  ')': 0.35,
  a: 0.58,
  b: 0.67,
  c: 0.61,
  d: 0.67,
  e: 0.61,
  f: 0.4,
  g: 0.66,
  h: 0.59,
  i: 0.25,
  j: 0.25,
  k: 0.57,
  l: 0.25,
  m: 0.92,
  n: 0.59,
  o: 0.65,
  p: 0.67,
  q: 0.67,
  r: 0.36,
  s: 0.51,
  t: 0.41,
  u: 0.59,
  v: 0.55,
  w: 0.86,
  x: 0.54,
  y: 0.57,
  z: 0.47,
  A: 0.69,
  B: 0.69,
  C: 0.78,
  D: 0.74,
  E: 0.6,
  F: 0.58,
  G: 0.81,
  H: 0.73,
  I: 0.27,
  J: 0.39,
  K: 0.67,
  L: 0.54,
  M: 0.87,
  N: 0.74,
  O: 0.88,
  P: 0.65,
  Q: 0.88,
  R: 0.65,
  S: 0.65,
  T: 0.53,
  U: 0.71,
  V: 0.68,
  W: 1.01,
  X: 0.64,
  Y: 0.65,
  Z: 0.58,
  '0': 0.72,
  '1': 0.39,
  '2': 0.6,
  '3': 0.61,
  '4': 0.65,
  '5': 0.62,
  '6': 0.6,
  '7': 0.55,
  '8': 0.63,
  '9': 0.6,
  é: 0.61,
  è: 0.61,
  ê: 0.61,
  ë: 0.61,
  à: 0.58,
  â: 0.58,
  î: 0.22,
  ï: 0.22,
  ô: 0.65,
  û: 0.59,
  ù: 0.59,
  ç: 0.61,
  É: 0.6,
  È: 0.6,
  À: 0.69,
  Ç: 0.78,
  œ: 1.07,
};
const FALLBACK_WIDTH = 0.7;
/** Marge de sécurité (arrondis du navigateur, crénage). */
const SAFETY = 1.04;

/** Tailles essayées, en % de la largeur de la carte : normale, puis légèrement réduites. */
export const FIT_SIZES = [2.6, 2.45, 2.3] as const;
const MIN_SIZE = 2.3;

/** Largeur d'un texte, en % de la largeur de la carte, pour une taille donnée. */
export function textWidth(text: string, fontCqw: number): number {
  let em = 0;
  for (const ch of text) em += WIDTHS[ch] ?? FALLBACK_WIDTH;
  return em * fontCqw * SAFETY;
}

export interface FittedText {
  text: string;
  /** Taille retenue, en % de la largeur de la carte. */
  fontCqw: number;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Plus grande taille à laquelle le texte tient, ou null. */
function sizeFor(text: string, widthCqw: number): number | null {
  return FIT_SIZES.find((size) => textWidth(text, size) <= widthCqw) ?? null;
}

const fitted = (text: string, widthCqw: number): FittedText | null => {
  const size = sizeFor(text, widthCqw);
  return size === null ? null : { text, fontCqw: size };
};

export function fitText(input: string, widthCqw: number): FittedText {
  const original = tidy(input);
  const whole = fitted(original, widthCqw);
  if (whole) return whole;

  // 2. Abréviations d'usage, une à une ; le dernier mot reste entier, sauf par un sigle.
  let text = original;
  for (const [pattern, short] of COMMON) {
    const acronym = short === short.toUpperCase() && !short.endsWith('.');
    const current = text;
    text = tidy(
      current.replace(pattern, (match, offset: number) => {
        if (offset + match.length >= current.length && !acronym) return match;
        // Casse conservée : « opérations » devient « opér. », « Opérations » devient « Opér. ».
        return match[0] === match[0]?.toLowerCase() && !acronym ? short.toLowerCase() : short;
      }),
    );
    const result = text !== current ? fitted(text, widthCqw) : null;
    if (result) return result;
  }

  // 3. Mot principal : ce qui précède le complément (« Opérateur des engins » : « Opérateur »),
  //    sauf un titre générique (« Responsable », « Directeur ») : seul, il ne dit rien.
  const words = original.split(' ');
  const cut = words.findIndex(
    (word, index) => index > 0 && PREPOSITIONS.has(word.toLowerCase().replace(/['’].*$/u, '')),
  );
  if (cut > 0) {
    const headText = words.slice(0, cut).join(' ');
    const generic = COMMON.some(([pattern]) => {
      pattern.lastIndex = 0;
      return pattern.test(headText);
    });
    const head = generic ? null : fitted(headText, widthCqw);
    if (head) return head;
  }

  // 4. Fin du texte abrégé : premiers mots retirés (« Resp. des opérations » : « des opérations »).
  const tail = text.split(' ');
  while (tail.length > 1 && sizeFor(tail.join(' '), widthCqw) === null) tail.shift();
  // Jamais de ligne commençant par une conjonction (« et administration »).
  while (tail.length > 1 && /^(et|and|&)$/iu.test(tail[0]!)) tail.shift();
  const rest = tail.join(' ');
  // Mot seul encore trop long : plus petite taille, l'affichage le termine par « … ».
  return { text: rest, fontCqw: sizeFor(rest, widthCqw) ?? MIN_SIZE };
}
