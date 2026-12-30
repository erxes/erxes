import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';
import { isRecord, parseBlocks } from './parseBlocks';

/** A block's text and marks, or a table's cells; a block of another kind has none. */
const isContent = (content: unknown) =>
  content === undefined ||
  typeof content === 'string' ||
  isRecord(content) ||
  (Array.isArray(content) &&
    content.every((part: unknown) => typeof part === 'string' || isRecord(part)));

/** Whether a block, and every one inside it, is of a type the editor has. */
const isKnown = (block: unknown): boolean =>
  isRecord(block) &&
  typeof block.type === 'string' &&
  Object.hasOwn(BLOCK_SCHEMA.blockSpecs, block.type) &&
  isContent(block.content) &&
  Array.isArray(block.children) &&
  block.children.every(isKnown);

/**
 * Stored content as blocks the editor can load. False when it isn't blocks or holds a type the
 * editor lacks, which would throw: it is read as HTML or text then.
 */
export const editorBlocks = (content: string) => {
  const blocks = parseBlocks(content);

  return blocks && blocks.every(isKnown) ? blocks : false;
};
