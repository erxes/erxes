import type { Block } from '@blocknote/core';
import { z } from 'zod';
import { jsonOf } from '../../../utils/json';
import { upgradeImageProps } from './parseImageElement';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The ids blocks, and those inside them, already have. */
const idsOf = (blocks: unknown[]): unknown[] =>
  blocks
    .filter(isRecord)
    .flatMap(({ id, children }) => [id, ...(Array.isArray(children) ? idsOf(children) : [])]);

/** `path`, or one after it that no block has yet. */
const freeId = (path: string, taken: ReadonlySet<unknown>): string =>
  taken.has(path) ? freeId(`${path}-`, taken) : path;

/**
 * A stored block, and those inside it, with an image's older props read as today's. BlockNote
 * drops props its schema lacks, so an old `imageStyle` would otherwise lose its float. A block
 * written through the API may have no id or children: it gets an id from its `path` in the text.
 */
const upgradeBlock = (value: unknown, path: string, taken: ReadonlySet<unknown>): unknown => {
  if (!isRecord(value)) return value;

  const { id, type, props, children } = value;

  return {
    ...value,
    id: id ?? freeId(path, taken),
    ...(type === 'image' && isRecord(props) ? { props: upgradeImageProps(props) } : {}),
    children: Array.isArray(children) ? upgradeBlocks(children, path, taken) : [],
  };
};

const upgradeBlocks = (blocks: unknown[], path: string, taken: ReadonlySet<unknown>): unknown[] =>
  blocks.map((block, index) => upgradeBlock(block, `${path}-${index}`, taken));

/** The editor checks the rest of a block when it loads it; here only that each has a type. */
const blockSchema = z.custom<Block>((block) => isRecord(block) && 'type' in block);

const blocksSchema = z.preprocess(
  (value) => (Array.isArray(value) ? upgradeBlocks(value, 'block', new Set(idsOf(value))) : value),
  z.array(blockSchema).min(1),
);

/** Stored editor content (blocks, or blocks as JSON); false when it is empty or not blocks. */
export const parseBlocks = (content: unknown) =>
  blocksSchema.or(jsonOf(blocksSchema)).safeParse(content).data ?? false;

/** The text inside a block tree in reading order; each block ends its line. */
const textOf = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(textOf).join('');

  if (typeof node !== 'object' || node === null) return '';

  if ('text' in node && typeof node.text === 'string') return node.text;

  const inner = Object.values(node).map(textOf).join('');

  return 'id' in node ? `${inner}\n` : inner;
};

/** Stored editor content, block JSON or HTML, as the plain text it shows. */
export const editorText = (content: string) => {
  const blocks = parseBlocks(content);

  return (blocks ? textOf(blocks) : content.replace(/<[^>]+>/g, ' ')).trim();
};
