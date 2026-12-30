import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';
import { isRecord, parseBlocks } from './parseBlocks';

/** Whether a block, and every one inside it, is of a type the editor has. */
const isKnown = (block: unknown): boolean =>
  isRecord(block) &&
  typeof block.type === 'string' &&
  Object.hasOwn(BLOCK_SCHEMA.blockSpecs, block.type) &&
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
