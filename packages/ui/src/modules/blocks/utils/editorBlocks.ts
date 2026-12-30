import type { Block } from '@blocknote/core';
import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';
import { parseBlocks } from './parseBlocks';

const isKnown = ({ type, children }: Block): boolean =>
  Object.hasOwn(BLOCK_SCHEMA.blockSpecs, type) && children.every(isKnown);

/**
 * Stored content as blocks the editor can load. False when it isn't blocks or holds a type the
 * editor lacks, which would throw: it is read as HTML or text then.
 */
export const editorBlocks = (content: string) => {
  const blocks = parseBlocks(content);

  return blocks && blocks.every(isKnown) ? blocks : false;
};
