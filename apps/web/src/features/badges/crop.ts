/**
 * Cadrage d'une photo dans un cadre aux proportions fixes (portrait 3:4) : l'image couvre
 * toujours le cadre, le zoom l'agrandit et le déplacement reste borné pour ne jamais laisser
 * de bord vide. Les calculs sont faits en pixels de l'image source.
 */
export interface CropState {
  /** 1 = l'image couvre juste le cadre ; jusqu'à MAX_ZOOM. */
  zoom: number;
  /** Centre du cadre dans l'image, de 0 à 1 sur chaque axe. */
  centerX: number;
  centerY: number;
}

export const MAX_ZOOM = 4;
export const INITIAL_CROP: CropState = { zoom: 1, centerX: 0.5, centerY: 0.5 };

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Zone de l'image source visible dans le cadre. */
export function cropRect(
  imageWidth: number,
  imageHeight: number,
  ratio: number,
  state: CropState,
): CropRect {
  const zoom = clamp(state.zoom, 1, MAX_ZOOM);
  // Plus grande zone aux proportions du cadre contenue dans l'image, réduite par le zoom.
  const baseWidth = Math.min(imageWidth, imageHeight * ratio);
  const width = baseWidth / zoom;
  const height = width / ratio;
  const x = clamp(state.centerX * imageWidth - width / 2, 0, imageWidth - width);
  const y = clamp(state.centerY * imageHeight - height / 2, 0, imageHeight - height);
  return { x, y, width, height };
}

/** Recentre l'état après un déplacement ou un zoom, pour qu'il reste dans les bornes. */
export function normalizeCrop(
  imageWidth: number,
  imageHeight: number,
  ratio: number,
  state: CropState,
): CropState {
  const rect = cropRect(imageWidth, imageHeight, ratio, state);
  return {
    zoom: clamp(state.zoom, 1, MAX_ZOOM),
    centerX: (rect.x + rect.width / 2) / imageWidth,
    centerY: (rect.y + rect.height / 2) / imageHeight,
  };
}

/**
 * Déplacement de la main sur le cadre (en pixels d'écran) : l'image suit le doigt, donc le
 * centre du cadre se déplace en sens inverse, à l'échelle de la zone visible.
 */
export function panCrop(
  imageWidth: number,
  imageHeight: number,
  ratio: number,
  state: CropState,
  deltaX: number,
  deltaY: number,
  frameWidth: number,
): CropState {
  const rect = cropRect(imageWidth, imageHeight, ratio, state);
  const scale = rect.width / frameWidth;
  return normalizeCrop(imageWidth, imageHeight, ratio, {
    ...state,
    centerX: state.centerX - (deltaX * scale) / imageWidth,
    centerY: state.centerY - (deltaY * scale) / imageHeight,
  });
}
