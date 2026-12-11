/** Largest square side kept for profile photos (sharp on retina up to the 168 px profile header). */
export const AVATAR_SIZE = 384;
const MAX_INPUT = 10 * 1024 * 1024;

/**
 * Crops the center square of an image file and resizes it to `size` px,
 * returning a compact JPEG data URL (~15–40 KB) for profile photos.
 */
export async function resizeToSquare(file: File, size = AVATAR_SIZE, quality = 0.85): Promise<string> {
  if (!/^image\/(png|jpe?g|webp|gif|avif)$/.test(file.type)) throw new Error('Escolha uma imagem PNG, JPG ou WebP.');
  if (file.size > MAX_INPUT) throw new Error('Imagem muito grande (máx. 10 MB).');
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(size, side);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', quality);
}

/* ------------------------------------------------------------------
   Manual crop (AvatarCropper): the image is shown covering a square
   frame, scaled by `zoom` (1 = the short side fills the frame) and
   moved by `x`/`y` (px of its center from the frame's center).
------------------------------------------------------------------- */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export interface CropView {
  /** natural size of the image */
  width: number;
  height: number;
  /** side of the square frame, in screen px */
  frame: number;
  zoom: number;
  x: number;
  y: number;
}

/** Screen px per image px at this zoom. */
export const cropScale = (v: Pick<CropView, 'width' | 'height' | 'frame' | 'zoom'>) => (v.frame / Math.min(v.width, v.height)) * v.zoom;

/** Keeps the zoom in range and the frame always covered by the image (no empty corners). */
export function clampView(v: CropView): CropView {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom));
  const s = cropScale({ ...v, zoom });
  const maxX = Math.max(0, (v.width * s - v.frame) / 2);
  const maxY = Math.max(0, (v.height * s - v.frame) / 2);
  // `|| 0` turns -0 into 0
  return { ...v, zoom, x: Math.min(maxX, Math.max(-maxX, v.x)) || 0, y: Math.min(maxY, Math.max(-maxY, v.y)) || 0 };
}

/** Zooms keeping the point under the frame's center in place. */
export function zoomView(v: CropView, zoom: number): CropView {
  const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const k = next / v.zoom;
  return clampView({ ...v, zoom: next, x: v.x * k, y: v.y * k });
}

/** The square of the source image that the frame shows, in image px. */
export function cropSource(view: CropView) {
  const v = clampView(view);
  const s = cropScale(v);
  const side = v.frame / s;
  return {
    sx: v.width / 2 - v.x / s - side / 2,
    sy: v.height / 2 - v.y / s - side / 2,
    side,
  };
}

/** Renders the framed square to a JPEG data URL of at most `size` px. */
export function renderCrop(img: CanvasImageSource, view: CropView, size = AVATAR_SIZE, quality = 0.85): string {
  const { sx, sy, side } = cropSource(view);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.max(1, Math.round(Math.min(size, side)));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Checks a photo before cropping (same rules as resizeToSquare). */
export function assertPhotoFile(file: File) {
  if (!/^image\/(png|jpe?g|webp|gif|avif)$/.test(file.type)) throw new Error('Escolha uma imagem PNG, JPG ou WebP.');
  if (file.size > MAX_INPUT) throw new Error('Imagem muito grande (máx. 10 MB).');
}
