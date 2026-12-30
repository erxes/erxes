import { expect, it } from 'vite-plus/test';
import { editorBlocks } from './editorBlocks';

const inside = (...children: unknown[]) => JSON.stringify([{ type: 'paragraph', children }]);

it('reads blocks of types the editor has, and those inside them', () => {
  expect(editorBlocks(inside({ type: 'paragraph' }))).toHaveLength(1);
});

it.each([
  ['a type the editor lacks', inside({ type: 'hologram' })],
  ['an empty child', inside(null)],
  ['a child without a type', inside({ content: [] })],
  ['a type that is no text', inside({ type: 7 })],
  ['content that is no text', inside({ type: 'paragraph', content: 7 })],
  ['an empty piece of content', inside({ type: 'paragraph', content: [null] })],
])('leaves %s to be read as text', (_, content) => {
  expect(editorBlocks(content)).toBe(false);
});
