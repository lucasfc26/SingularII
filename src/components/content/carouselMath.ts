/** Pure helpers behind <Carousel> (unit-tested in carouselMath.test.ts). */

export interface PerView {
  base: number;
  sm: number;
  lg: number;
}

export function carouselMetrics(width: number, count: number, perView: PerView, gap: number) {
  const pv = width >= 1024 ? perView.lg : width >= 640 ? perView.sm : perView.base;
  const slots = Math.ceil(pv);
  const itemW = width ? (width - gap * (slots - 1)) / pv : 0;
  const maxIndex = Math.max(0, count - Math.floor(pv));
  return { pv, slots, itemW, step: itemW + gap, maxIndex };
}

/** Next index with wrap-around: past the last page goes back to the first and vice versa. */
export function loopIndex(i: number, maxIndex: number) {
  if (maxIndex <= 0) return 0;
  if (i > maxIndex) return 0;
  if (i < 0) return maxIndex;
  return i;
}

export const clampIndex = (i: number, maxIndex: number) => Math.max(0, Math.min(maxIndex, i));
