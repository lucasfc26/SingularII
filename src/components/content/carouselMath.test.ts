import { describe, expect, it } from 'vitest';
import { carouselMetrics, clampIndex, loopIndex } from './carouselMath';

const PV = { base: 1.1, sm: 2, lg: 3 };

describe('carousel', () => {
  it('desktop shows exactly 3 whole cards that fill the content width (centered, no cut card)', () => {
    const width = 1216;
    const m = carouselMetrics(width, 5, PV, 20);
    expect(m.pv).toBe(3);
    expect(m.itemW * 3 + 20 * 2).toBeCloseTo(width);
    expect(m.maxIndex).toBe(2); // 5 items, 3 visible → pages 1..3
  });
  it('regression: next on the last page loops back to the first (5/5 → 1/5)', () => {
    const { maxIndex } = carouselMetrics(375, 5, PV, 20); // phone: one card per page
    expect(maxIndex).toBe(4);
    expect(loopIndex(maxIndex + 1, maxIndex)).toBe(0);
  });
  it('previous on the first page goes to the last one', () => expect(loopIndex(-1, 4)).toBe(4));
  it('in-range moves are unchanged and drag is clamped', () => {
    expect(loopIndex(2, 4)).toBe(2);
    expect(clampIndex(9, 4)).toBe(4);
    expect(clampIndex(-3, 4)).toBe(0);
  });
  it('with fewer items than slots there is a single page', () => {
    const m = carouselMetrics(1280, 2, PV, 20);
    expect(m.maxIndex).toBe(0);
    expect(loopIndex(1, m.maxIndex)).toBe(0);
  });
  it('tablet shows two cards', () => expect(carouselMetrics(800, 6, PV, 20).pv).toBe(2));
});
