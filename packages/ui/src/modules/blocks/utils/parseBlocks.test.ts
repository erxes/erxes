import { describe, expect, it } from 'vite-plus/test';
import { editorText, parseBlocks } from './parseBlocks';

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('parseBlocks', () => {
  it('reads blocks without ids, as the API may store them, and gives each its own', () => {
    const blocks = parseBlocks(
      JSON.stringify([
        { ...paragraph('First'), children: [paragraph('Inside')] },
        paragraph('Next'),
      ]),
    );

    if (!blocks) throw new Error('not read');

    const ids = blocks.flatMap((block) => [block.id, ...block.children.map((child) => child.id)]);

    expect(ids.filter((id) => typeof id === 'string' && id !== '')).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });

  it('gives a block without an id one that no other block has', () => {
    const blocks = parseBlocks([{ id: 'block-1', ...paragraph('First') }, paragraph('Next')]);

    if (!blocks) throw new Error('not read');

    expect(blocks[0]?.id).toBe('block-1');
    expect(blocks[1]?.id).toMatch(/./);
    expect(blocks[1]?.id).not.toBe('block-1');
  });

  it('keeps the ids blocks have', () => {
    const blocks = parseBlocks([{ id: 'b1', ...paragraph('First') }]);

    expect(blocks && blocks[0]?.id).toBe('b1');
  });

  it('is false for text that is not blocks', () => {
    expect(parseBlocks('')).toBe(false);
    expect(parseBlocks('<p>Hello</p>')).toBe(false);
    expect(parseBlocks('[]')).toBe(false);
  });
});

describe('editorText', () => {
  it('is one line per block, ids or not', () => {
    expect(editorText(JSON.stringify([paragraph('First'), paragraph('Next')]))).toBe('First\nNext');
  });
});
