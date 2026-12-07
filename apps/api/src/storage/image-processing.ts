import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readImageHeader } from './image-header';

/** Au-delà, l'image est refusée avant tout décodage (protection mémoire). */
const MAX_SIDE = 8_000;

export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

export interface ProcessedImage {
  data: Buffer;
  contentType: 'image/jpeg' | 'image/png';
  extension: 'jpg' | 'png';
}

/** Image refusée : format inconnu, fichier vide, trop lourd, démesuré ou illisible. */
export class InvalidImageError extends Error {
  constructor() {
    super('Image refusée');
  }
}

export type ImageFit =
  /** Recadrage centré aux proportions demandées, puis JPEG (photos). */
  | { mode: 'cover'; width: number; height: number; quality?: number }
  /** Proportions et transparence conservées, sans agrandissement, puis PNG (logos). */
  | { mode: 'contain'; width: number; height: number };

/**
 * Prépare une image envoyée par un utilisateur : format et dimensions lus dans l'en-tête avant
 * tout décodage, puis image redessinée et ré-encodée. Les métadonnées (position GPS, appareil)
 * ne sont jamais conservées et aucun contenu actif (SVG) n'est accepté.
 */
export async function processImage(
  file: UploadedImage | undefined,
  maxBytes: number,
  fit: ImageFit,
): Promise<ProcessedImage> {
  if (!file || file.size === 0 || file.size > maxBytes) throw new InvalidImageError();
  const header = readImageHeader(file.buffer);
  if (
    !header ||
    header.width < 1 ||
    header.height < 1 ||
    header.width > MAX_SIDE ||
    header.height > MAX_SIDE
  ) {
    throw new InvalidImageError();
  }

  try {
    const image = await loadImage(file.buffer);
    if (fit.mode === 'cover') {
      const ratio = fit.width / fit.height;
      const sourceWidth = Math.min(image.width, image.height * ratio);
      const sourceHeight = sourceWidth / ratio;
      const canvas = createCanvas(fit.width, fit.height);
      canvas
        .getContext('2d')
        .drawImage(
          image,
          (image.width - sourceWidth) / 2,
          (image.height - sourceHeight) / 2,
          sourceWidth,
          sourceHeight,
          0,
          0,
          fit.width,
          fit.height,
        );
      return {
        data: await canvas.encode('jpeg', fit.quality ?? 85),
        contentType: 'image/jpeg',
        extension: 'jpg',
      };
    }
    const scale = Math.min(1, fit.width / image.width, fit.height / image.height);
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = createCanvas(width, height);
    canvas.getContext('2d').drawImage(image, 0, 0, width, height);
    return { data: await canvas.encode('png'), contentType: 'image/png', extension: 'png' };
  } catch {
    throw new InvalidImageError();
  }
}
