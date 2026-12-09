import type { Topic, TopicColSpan, TopicLayout } from '@/types';

export const COLS = 6;
export const DEFAULT_LAYOUT: TopicLayout = { colSpan: 2, rowSpan: 1 };

export const WIDTH_OPTIONS: { value: TopicColSpan; label: string }[] = [
  { value: 2, label: '1/3 da linha' },
  { value: 3, label: '1/2 da linha' },
  { value: 4, label: '2/3 da linha' },
  { value: 6, label: 'Linha inteira' },
];

/** Row presets the admin can apply to consecutive cards. */
export const ROW_PRESETS: { id: string; label: string; spans: TopicColSpan[] }[] = [
  { id: '3', label: '3 iguais', spans: [2, 2, 2] },
  { id: '2', label: '2 iguais', spans: [3, 3] },
  { id: 'wide-left', label: 'Largo + estreito', spans: [4, 2] },
  { id: 'wide-right', label: 'Estreito + largo', spans: [2, 4] },
  { id: '1', label: '1 inteiro', spans: [6] },
];

export const layoutOf = (t: Topic): TopicLayout => t.layout ?? legacyLayout(t);

function legacyLayout(t: Topic): TopicLayout {
  if (t.span === 'wide') return { colSpan: 4, rowSpan: 2 };
  if (t.span === 'tall') return { colSpan: 2, rowSpan: 2 };
  return DEFAULT_LAYOUT;
}

export const sortTopics = (ts: Topic[]) => [...ts].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.name.localeCompare(b.name, 'pt-BR'));

/** Static class names (Tailwind needs literal strings to generate them). */
const COL_CLASS: Record<TopicColSpan, string> = {
  2: 'md:col-span-2',
  3: 'md:col-span-3',
  4: 'md:col-span-4',
  6: 'md:col-span-6',
};
/** On tablets (2-column grid) wide cards take the whole row. */
const SM_CLASS: Record<TopicColSpan, string> = { 2: 'sm:col-span-1', 3: 'sm:col-span-1', 4: 'sm:col-span-2', 6: 'sm:col-span-2' };

export function gridClass(l: TopicLayout) {
  return [SM_CLASS[l.colSpan], COL_CLASS[l.colSpan], l.rowSpan === 2 ? 'md:row-span-2' : ''].filter(Boolean).join(' ');
}

/** Cards that are big enough to show the long description and large visual. */
export const isLarge = (l: TopicLayout) => l.colSpan >= 4 || l.rowSpan === 2;

export interface PlacedTopic {
  topic: Topic;
  row: number;
  col: number;
  layout: TopicLayout;
}

/**
 * Simulates CSS grid auto-placement (row-major, no dense packing) on a
 * 6-column grid. Used by the admin preview and to detect empty cells.
 */
export function placeTopics(ts: Topic[], cols = COLS): { placed: PlacedTopic[]; rows: number; holes: { row: number; col: number }[] } {
  const occupied: boolean[][] = [];
  const isFree = (r: number, c: number) => !occupied[r]?.[c];
  const mark = (r: number, c: number) => ((occupied[r] ??= [])[c] = true);
  const placed: PlacedTopic[] = [];
  let cursorR = 0;
  let cursorC = 0;
  for (const topic of ts) {
    const layout = layoutOf(topic);
    const w = Math.min(layout.colSpan, cols);
    const h = layout.rowSpan;
    let r = cursorR;
    let c = cursorC;
    for (;;) {
      if (c + w > cols) {
        r++;
        c = 0;
        continue;
      }
      let fits = true;
      for (let dr = 0; dr < h && fits; dr++) for (let dc = 0; dc < w && fits; dc++) fits = isFree(r + dr, c + dc);
      if (fits) break;
      c++;
    }
    for (let dr = 0; dr < h; dr++) for (let dc = 0; dc < w; dc++) mark(r + dr, c + dc);
    placed.push({ topic, row: r, col: c, layout });
    cursorR = r;
    cursorC = c + w;
  }
  const rows = occupied.length;
  const holes: { row: number; col: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (isFree(r, c)) holes.push({ row: r, col: c });
  return { placed, rows, holes };
}

/** Apply a row preset to `count` topics starting at `start` (returns new array). */
export function applyPreset(ts: Topic[], start: number, spans: TopicColSpan[]): Topic[] {
  return ts.map((t, i) => {
    const k = i - start;
    return k >= 0 && k < spans.length ? { ...t, layout: { colSpan: spans[k]!, rowSpan: 1 } } : t;
  });
}
