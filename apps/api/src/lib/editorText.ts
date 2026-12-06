import { newId } from '@erxes/core-db';

/** Stored editor content's blocks: a JSON array whose items each have an id and a type. */
const blocksOf = (content: string): unknown[] | false => {
  if (!content.startsWith('[')) return false;

  try {
    const value: unknown = JSON.parse(content);

    return Array.isArray(value) &&
      value.length > 0 &&
      value.every((block) => typeof block === 'object' && block && 'id' in block && 'type' in block)
      ? value
      : false;
  } catch {
    return false;
  }
};

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const stringOf = (value: unknown) => (typeof value === 'string' ? value : '');

const propsOf = (node: Node) => (isNode(node.props) ? node.props : {});

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const MEDIA = new Set(['file', 'image', 'video', 'audio']);

const inlineText = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(inlineText).join('');

  if (!isNode(node)) return '';

  if (typeof node.text === 'string') return node.text;

  if (node.type === 'mention') return `@${stringOf(propsOf(node).fullName)}`;

  if (node.type === 'link') {
    const text = inlineText(node.content);
    const href = stringOf(node.href);

    return href && href !== text ? `${text} (${href})` : text;
  }

  if (node.type === 'tableContent') {
    return listOf(node.rows)
      .map((row) => (isNode(row) ? listOf(row.cells).map(inlineText).join(' | ') : ''))
      .join('\n');
  }

  return Object.values(node).map(inlineText).join('');
};

const markerOf = (block: Node, number: number) => {
  if (block.type === 'bulletListItem') return '• ';

  if (block.type === 'numberedListItem') return `${number}. `;

  if (block.type === 'checkListItem') return propsOf(block).checked === true ? '☑ ' : '☐ ';

  return '';
};

const blocksText = (blocks: unknown[], depth = 0): string =>
  blocks
    .reduce<{ lines: string[]; number: number }>(
      (acc, block) => {
        if (!isNode(block)) return acc;

        const number = block.type === 'numberedListItem' ? acc.number + 1 : 0;

        const own = MEDIA.has(stringOf(block.type))
          ? stringOf(propsOf(block).name) || stringOf(propsOf(block).url)
          : inlineText(block.content);

        return {
          lines: [
            ...acc.lines,
            `${'  '.repeat(depth)}${markerOf(block, number)}${own}\n`,
            blocksText(listOf(block.children), depth + 1),
          ],
          number,
        };
      },
      { lines: [], number: 0 },
    )
    .lines.join('');

const mentionsOf = (node: unknown): string[] => {
  if (Array.isArray(node)) return node.flatMap(mentionsOf);

  if (!isNode(node)) return [];

  if (node.type === 'mention') {
    const { _id: id } = propsOf(node);

    return [stringOf(id)].filter(Boolean);
  }

  return Object.values(node).flatMap(mentionsOf);
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const entity = (whole: string, name: string) => {
  const code = /^#x/i.test(name)
    ? Number.parseInt(name.slice(2), 16)
    : name.startsWith('#')
      ? Number(name.slice(1))
      : Number.NaN;

  return Number.isNaN(code) ? (ENTITIES[name.toLowerCase()] ?? whole) : String.fromCodePoint(code);
};

/** HTML (records from before the block editor) as its text, a line per paragraph. */
const htmlText = (html: string) =>
  html
    .replaceAll(/<br\s*\/?>/gi, '\n')
    .replaceAll(/<\/(p|div|li|h[1-6]|blockquote|pre|tr)>/gi, '\n')
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, entity);

/** Stored editor content, block JSON or HTML, as the plain text it shows: what a file holds. */
const tidy = (text: string) => text.replaceAll(/\n{3,}/g, '\n\n').trim();

export const editorText = (content: string) => {
  const blocks = blocksOf(content);

  return tidy(blocks ? blocksText(blocks) : htmlText(content));
};

export const noteText = (body: string) => {
  const blocks = blocksOf(body);

  return blocks
    ? { body: tidy(blocksText(blocks)), mentions: [...new Set(mentionsOf(blocks))] }
    : { body, mentions: [] };
};

/**
 * A file's text as the editor stores it: block JSON, a paragraph per line, so the lines
 * survive (the editor reads other text as HTML, which joins them). Block JSON stays as it is.
 */
export const editorBlocks = (text: string) =>
  blocksOf(text)
    ? text
    : JSON.stringify(
        text.split(/\r?\n/).map((line) => ({
          id: newId(),
          type: 'paragraph',
          props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
          content: line ? [{ type: 'text', text: line, styles: {} }] : [],
          children: [],
        })),
      );
