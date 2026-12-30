import type { EmailNode } from '@erxes/core-db';
import { replaceExpressions } from './templates';

/** `event.payload.lines.*.name`: the list, then a field of each of its items. */
const EACH = /^([^|]*?)\.\*\./;

type Rewrite = (expression: string) => string;

const inText = (value: string, rewrite: Rewrite) =>
  replaceExpressions(value, (expression) => `{{${rewrite(expression)}}}`);

const rewriteAttrs = (
  attrs: NonNullable<EmailNode['attrs']>,
  rewrite: Rewrite,
  isField = false,
): NonNullable<EmailNode['attrs']> =>
  Object.fromEntries(
    Object.entries(attrs).map(([key, value]) => {
      if (typeof value !== 'string') return [key, value];

      return [key, isField && key === 'id' ? rewrite(value) : inText(value, rewrite)];
    }),
  );

/** The node with every placeholder in it rewritten: its fields, texts, links and attributes. */
const rewriteNode = (node: EmailNode, rewrite: Rewrite): EmailNode => ({
  ...node,
  ...(node.text !== undefined && { text: inText(node.text, rewrite) }),
  ...(node.attrs && { attrs: rewriteAttrs(node.attrs, rewrite, node.type === 'variable') }),
  ...(node.marks && {
    marks: node.marks.map((mark) => ({
      ...mark,
      ...(mark.attrs && { attrs: rewriteAttrs(mark.attrs, rewrite) }),
    })),
  }),
  ...(node.content && { content: node.content.map((child) => rewriteNode(child, rewrite)) }),
});

const listsIn = (row: EmailNode) => {
  const lists = new Set<string>();

  rewriteNode(row, (expression) => {
    const list = EACH.exec(expression)?.[1]?.trim();

    if (list) lists.add(list);

    return expression;
  });

  return [...lists];
};

/**
 * The document with each table row that reads a list's items (`lines.*.name`) written once per
 * item (`lines.0.name`, `lines.1.name` …), and not at all for an empty list. A row around a
 * nested table repeats only for its own fields. `sizeOf` answers how many items a list holds.
 */
export const repeatRows = (node: EmailNode, sizeOf: (list: string) => number): EmailNode => {
  if (!node.content) return node;

  return {
    ...node,
    content: node.content.flatMap((child) => {
      const inner = repeatRows(child, sizeOf);
      const lists = inner.type === 'tableRow' ? listsIn(inner) : [];

      if (!lists.length) return [inner];

      return Array.from({ length: Math.max(...lists.map(sizeOf)) }, (_, index) =>
        rewriteNode(inner, (expression) =>
          expression.replace(EACH, (_whole, list: string) => `${list}.${index}.`),
        ),
      );
    }),
  };
};
