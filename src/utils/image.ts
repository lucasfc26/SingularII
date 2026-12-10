/** Largest square side kept for profile photos (enough for retina at 128 px). */
export const AVATAR_SIZE = 256;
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
