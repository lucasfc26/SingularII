import { describe, expect, it } from 'vitest';
import { blocksToText, hasBlocks, textToBlocks } from './richBlocks';

describe('descrições em blocos', () => {
  it('old plain text opens as paragraphs (HTML escaped) and goes back to the same text', () => {
    const blocks = textToBlocks('Primeiro <b>parágrafo</b>\n\nSegundo\ncom quebra');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: 'paragraph', html: 'Primeiro &lt;b&gt;parágrafo&lt;/b&gt;' });
    expect(blocksToText(blocks)).toBe('Primeiro <b>parágrafo</b>\n\nSegundo\ncom quebra');
  });
  it('text of headings, lists and formatted paragraphs (for cards and search)', () => {
    const text = blocksToText([
      { id: '1', type: 'heading', level: 2, text: 'Sobre' },
      { id: '2', type: 'paragraph', html: 'Uma <strong>palestra</strong>' },
      { id: '3', type: 'list', ordered: false, items: ['a', '<em>b</em>'] },
    ]);
    expect(text).toBe('Sobre\n\nUma palestra\n\n• a\n• b');
  });
  it('an empty paragraph is no content', () => {
    expect(hasBlocks([{ id: '1', type: 'paragraph', html: '' }])).toBe(false);
    expect(hasBlocks([{ id: '1', type: 'image', src: 'x.jpg' }])).toBe(true);
    expect(hasBlocks(undefined)).toBe(false);
  });
});
