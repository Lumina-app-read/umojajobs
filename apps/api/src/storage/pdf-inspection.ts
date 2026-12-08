/**
 * Contrôles d'un PDF reçu, avant tout stockage. Le type déclaré par le navigateur n'est pas
 * fiable : seule la signature du contenu compte. Les PDF contenant des éléments actifs
 * (JavaScript, lancement d'application, fichiers incorporés) sont refusés : ils n'ont rien à
 * faire dans une annonce d'emploi et constituent le principal vecteur d'attaque par PDF.
 */

import { inflateSync } from 'node:zlib';

const PDF_SIGNATURE = Buffer.from('%PDF-');

/** Noms PDF des éléments actifs (comparés après décodage des séquences #xx). */
const ACTIVE_NAMES = new Set([
  'JavaScript',
  'JS',
  'Launch',
  'EmbeddedFile',
  'EmbeddedFiles',
  'RichMedia',
  'OpenAction',
  'AA',
  'XFA',
  'SubmitForm',
  'ImportData',
  'GoToR',
  'GoToE',
]);

/** Plafond de décompression des flux d'objets (protection contre les bombes de décompression). */
const MAX_INFLATED_BYTES = 50 * 1024 * 1024;

export type PdfProblem = 'not_pdf' | 'active_content';

/**
 * Les noms sont lus comme le ferait un lecteur PDF : « /J#61vaScript » vaut « /JavaScript ».
 * Les dictionnaires rangés dans des flux d'objets compressés (/ObjStm, PDF 1.5 et plus) sont
 * décompressés puis contrôlés de la même façon ; un flux d'objets illisible est refusé.
 */
export function inspectPdf(content: Buffer): PdfProblem | null {
  // La signature doit apparaître dans les premiers octets (la norme tolère un court préambule).
  const head = content.subarray(0, 1024);
  if (head.indexOf(PDF_SIGNATURE) === -1) return 'not_pdf';
  if (hasActiveName(content)) return 'active_content';

  let inflatedTotal = 0;
  for (const stream of objectStreams(content)) {
    let inflated: Buffer;
    try {
      inflated = inflateSync(stream, { maxOutputLength: MAX_INFLATED_BYTES - inflatedTotal });
    } catch {
      return 'active_content';
    }
    inflatedTotal += inflated.length;
    if (hasActiveName(inflated)) return 'active_content';
  }
  return null;
}

/** Délimiteurs et blancs qui terminent un nom PDF (ISO 32000-1, 7.2.2). */
function endsName(byte: number): boolean {
  return (
    byte <= 0x20 ||
    byte === 0x2f || // /
    byte === 0x28 || // (
    byte === 0x29 || // )
    byte === 0x3c || // <
    byte === 0x3e || // >
    byte === 0x5b || // [
    byte === 0x5d || // ]
    byte === 0x7b || // {
    byte === 0x7d || // }
    byte === 0x25 // %
  );
}

/** Nom PDF commençant à `start` (après la barre oblique), séquences #xx décodées. */
function readName(content: Buffer, start: number): { name: string; end: number } {
  const bytes: number[] = [];
  let index = start;
  while (index < content.length && !endsName(content[index]!)) {
    const byte = content[index]!;
    if (byte === 0x23 && index + 2 < content.length) {
      const code = Number.parseInt(content.toString('latin1', index + 1, index + 3), 16);
      if (!Number.isNaN(code)) {
        bytes.push(code);
        index += 3;
        continue;
      }
    }
    bytes.push(byte);
    index += 1;
    if (bytes.length > 127) break; // la norme limite un nom à 127 octets
  }
  return { name: Buffer.from(bytes).toString('latin1'), end: index };
}

function hasActiveName(content: Buffer): boolean {
  let index = content.indexOf(0x2f);
  while (index !== -1) {
    const { name, end } = readName(content, index + 1);
    if (ACTIVE_NAMES.has(name)) return true;
    index = content.indexOf(0x2f, Math.max(end, index + 1));
  }
  return false;
}

/** Contenu brut des flux dont le dictionnaire porte /Type /ObjStm. */
function* objectStreams(content: Buffer): Generator<Buffer> {
  const keyword = Buffer.from('stream');
  const endKeyword = Buffer.from('endstream');
  let index = content.indexOf(keyword);
  while (index !== -1) {
    const isEnd = index >= 3 && content.toString('latin1', index - 3, index) === 'end';
    if (!isEnd) {
      const dictStart = Math.max(0, content.lastIndexOf(Buffer.from('obj'), index));
      const dictionary = content.subarray(dictStart, index);
      let dataStart = index + keyword.length;
      if (content[dataStart] === 0x0d) dataStart += 1;
      if (content[dataStart] === 0x0a) dataStart += 1;
      const dataEnd = content.indexOf(endKeyword, dataStart);
      if (dataEnd === -1) return;
      if (dictionaryNames(dictionary).has('ObjStm')) {
        yield content.subarray(dataStart, dataEnd);
      }
      index = content.indexOf(keyword, dataEnd + endKeyword.length);
      continue;
    }
    index = content.indexOf(keyword, index + keyword.length);
  }
}

function dictionaryNames(dictionary: Buffer): Set<string> {
  const names = new Set<string>();
  let index = dictionary.indexOf(0x2f);
  while (index !== -1) {
    const { name, end } = readName(dictionary, index + 1);
    names.add(name);
    index = dictionary.indexOf(0x2f, Math.max(end, index + 1));
  }
  return names;
}

/** Nom de fichier affichable et sûr : sans chemin, sans caractère de contrôle, extension imposée. */
export function safeFileName(name: string, extension: 'pdf' | 'jpg' = 'pdf'): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .normalize('NFC')
    .split('')
    .filter((char) => {
      const code = char.charCodeAt(0);
      // Caractères de contrôle et caractères interdits dans les noms de fichiers.
      return code > 0x1f && code !== 0x7f && !'"<>|:*?'.includes(char);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  const withoutExtension = cleaned.replace(/\.(pdf|jpe?g|png|webp)$/i, '') || 'document';
  return `${withoutExtension}.${extension}`;
}
