import type { Block } from '@/types';
import { uid } from './format';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
/** Editor HTML → text: line breaks kept, tags removed, entities decoded. */
const htmlToText = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e]!)
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();

/** Plain text (paragraphs separated by a blank line) → paragraph blocks: opens old texts in the block editor. */
export function textToBlocks(text: string | undefined): Block[] {
  const paras = (text ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return paras.map((p) => ({ id: uid('b'), type: 'paragraph', html: escapeHtml(p).replace(/\n/g, '<br>') }));
}

/** Blocks → plain text, for cards, search, e-mails and SEO (paragraphs separated by a blank line). */
export function blocksToText(blocks: Block[] | undefined): string {
  const parts: string[] = [];
  for (const b of blocks ?? []) {
    switch (b.type) {
      case 'heading': parts.push(b.text); break;
      case 'paragraph': parts.push(htmlToText(b.html)); break;
      case 'list': parts.push(b.items.map((i) => `• ${htmlToText(i)}`).join('\n')); break;
      case 'quote': parts.push(b.cite ? `“${b.text}” — ${b.cite}` : `“${b.text}”`); break;
      case 'callout': parts.push([b.title, b.text].filter(Boolean).join(': ')); break;
      case 'image': case 'video': case 'formula': if (b.caption) parts.push(b.caption); break;
      case 'chart': if (b.title) parts.push(b.title); break;
    }
  }
  return parts.map((p) => p.trim()).filter(Boolean).join('\n\n');
}

/** True when the blocks have something to show (an empty paragraph does not count). */
export const hasBlocks = (blocks: Block[] | undefined): blocks is Block[] => !!blocks?.length && (blocks.some((b) => b.type !== 'paragraph') || !!blocksToText(blocks));
