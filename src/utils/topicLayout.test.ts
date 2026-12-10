import { describe, expect, it } from 'vitest';
import type { Topic } from '@/types';
import { topics } from '@/data/taxonomy';
import { applyPreset, gridClass, isLarge, placeTopics, sortTopics } from './topicLayout';

const t = (slug: string, colSpan: 2 | 3 | 4 | 6, rowSpan: 1 | 2 = 1): Topic => ({
  id: slug, slug, name: slug, tagline: '', description: '', cover: '', visual: 'cosmos', keyFigure: { label: '', value: '' }, layout: { colSpan, rowSpan },
});

describe('topic grid layout', () => {
  it('regression: the default /explorar layout has no empty cells (Matéria Escura aligned)', () => {
    const { holes, placed } = placeTopics(sortTopics(topics));
    expect(holes).toEqual([]);
    const dm = placed.find((p) => p.topic.slug === 'materia-escura')!;
    const ee = placed.find((p) => p.topic.slug === 'energia-escura')!;
    expect(dm.layout.rowSpan).toBe(1);
    expect(dm.row).toBe(ee.row);
  });
  it('the old layout (tall Matéria Escura) left holes — what the bug looked like', () => {
    const old = sortTopics(topics).map((x) => (x.slug === 'materia-escura' ? { ...x, layout: { colSpan: 2 as const, rowSpan: 2 as const } } : x));
    expect(placeTopics(old).holes.length).toBeGreaterThan(0);
  });
  it('places a big card spanning two rows next to a tall one', () => {
    const { placed, rows, holes } = placeTopics([t('a', 4, 2), t('b', 2, 2), t('c', 2), t('d', 2), t('e', 2)]);
    expect(placed.map((p) => [p.row, p.col])).toEqual([[0, 0], [0, 4], [2, 0], [2, 2], [2, 4]]);
    expect(rows).toBe(3);
    expect(holes).toEqual([]);
  });
  it('wraps a card that does not fit in the current row and reports the hole', () => {
    const { placed, holes } = placeTopics([t('a', 4), t('b', 3)]);
    expect(placed[1]).toMatchObject({ row: 1, col: 0 });
    expect(holes.length).toBe(2 + 3);
  });
  it('row presets set widths for consecutive cards', () => {
    const out = applyPreset([t('a', 2), t('b', 2), t('c', 2), t('d', 2)], 1, [4, 2]);
    expect(out.map((x) => x.layout!.colSpan)).toEqual([2, 4, 2, 2]);
  });
  it('class names: wide cards take the full tablet row; tall cards span two rows on desktop', () => {
    expect(gridClass({ colSpan: 4, rowSpan: 2 })).toBe('sm:col-span-2 md:col-span-4 md:row-span-2');
    expect(gridClass({ colSpan: 3, rowSpan: 1 })).toBe('sm:col-span-1 md:col-span-3');
    expect(isLarge({ colSpan: 2, rowSpan: 1 })).toBe(false);
    expect(isLarge({ colSpan: 2, rowSpan: 2 })).toBe(true);
  });
});
