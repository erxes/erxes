import { BROADCAST_PLACEHOLDERS, type BroadcastPlaceholder } from '@erxes/core-contract';
import { type EmailNode, isEmailDocument } from '~/modules/email/emailDocument';
import { placeholderLabel, templateParts } from './templateText';
import type { FieldInfo } from './useAutomationFields';
import { chipLabel } from './useTokenField';

type Marks = EmailNode['marks'];

const DEFAULT = /^\|\s*default:\s*"([^"{}|]*)"\s*$/;

export const fieldOf = (expression: string, fields: FieldInfo[]) => {
  const at = expression.indexOf('|');
  const path = (at < 0 ? expression : expression.slice(0, at)).trim();

  return {
    id: expression,
    label: chipLabel(path, at < 0 ? undefined : expression.slice(at), fields),
  };
};

const fieldNode = (
  field: { id: string; label: string },
  fallback: string | null,
  marks?: Marks,
): EmailNode => ({ type: 'variable', attrs: { ...field, fallback }, ...(marks && { marks }) });

const textNode = (text: string, marks?: Marks): EmailNode[] =>
  text ? [{ type: 'text', text, ...(marks && { marks }) }] : [];

const lineNodes = (line: string, fields: FieldInfo[]) =>
  templateParts(line).flatMap((part) => {
    if ('text' in part) return textNode(part.text);

    const fallback = DEFAULT.exec(part.filters ?? '')?.[1];
    const id = fallback === undefined ? part.token.slice(2, -2).trim() : part.path;

    return [fieldNode(fieldOf(id, fields), fallback ?? null)];
  });

const textDocument = (text: string, fields: FieldInfo[]): EmailNode => ({
  type: 'doc',
  content: text.split(/\n{2,}/).map((paragraph) => ({
    type: 'paragraph',
    content: paragraph
      .split('\n')
      .flatMap((line, index) => [
        ...(index ? [{ type: 'hardBreak' }] : []),
        ...lineNodes(line, fields),
      ]),
  })),
});

const cellNode = (type: 'tableHeader' | 'tableCell', content: EmailNode, isNumber: boolean) => ({
  type,
  content: [
    {
      type: 'paragraph',
      ...(isNumber && { attrs: { style: 'text-align:right' } }),
      content: [content],
    },
  ],
});

/**
 * A list of objects (an order's lines) as a table: a heading per column and one row, which core
 * repeats for every item. Null for any other value.
 */
export const itemsTable = (path: string, fields: FieldInfo[]): EmailNode | null => {
  const list = fields.find((field) => field.path === path);

  if (!list?.items) return null;

  return {
    type: 'table',
    content: [
      {
        type: 'tableRow',
        content: list.items.map(({ label, type }) =>
          cellNode('tableHeader', { type: 'text', text: label }, type === 'number'),
        ),
      },
      {
        type: 'tableRow',
        content: list.items.map(({ key, label, type }) =>
          cellNode(
            'tableCell',
            fieldNode({ id: `${path}.*.${key}`, label }, null),
            type === 'number',
          ),
        ),
      },
    ],
  };
};

export const emailBodyDocument = (value: unknown, fields: FieldInfo[]) => {
  if (isEmailDocument(value)) return value;

  return typeof value === 'string' && value ? textDocument(value, fields) : null;
};

export type TemplateTarget = {
  subject: 'customer' | 'company';
  organization: string;
  fields: FieldInfo[];
  nameOf: (placeholder: BroadcastPlaceholder) => string;
};

const pathOf = (name: BroadcastPlaceholder, subject: TemplateTarget['subject']) => {
  switch (name) {
    case 'fullName':
      return subject === 'company' ? 'subject.primaryName' : 'subject.fullName';
    case 'email':
      return 'subject.primaryEmail';
    case 'phone':
      return 'subject.primaryPhone';
    case 'organization':
      return null;
    default:
      return `subject.${name}`;
  }
};

const placeholderNodes = (
  name: string,
  fallback: string,
  target: TemplateTarget,
  marks: Marks,
): EmailNode[] => {
  const placeholder = BROADCAST_PLACEHOLDERS.find((item) => item === name);

  if (!placeholder) return textNode(fallback, marks);

  const path = pathOf(placeholder, target.subject);

  if (path === null) return textNode(target.organization, marks);

  const label = placeholderLabel(path, undefined, target.fields) ?? target.nameOf(placeholder);

  return [fieldNode({ id: path, label }, fallback || null, marks)];
};

const TYPED = /\{\{\s*([A-Za-z]+)\s*(?:\|([^{}]*))?\}\}/g;

const typedNodes = (text: string, target: TemplateTarget, marks: Marks): EmailNode[] => {
  const nodes: EmailNode[] = [];
  let at = 0;

  for (const match of text.matchAll(TYPED)) {
    nodes.push(
      ...textNode(text.slice(at, match.index), marks),
      ...placeholderNodes(match[1] ?? '', match[2]?.trim() ?? '', target, marks),
    );
    at = match.index + match[0].length;
  }

  return [...nodes, ...textNode(text.slice(at), marks)];
};

const IN_LINK = /\{\{\s*([A-Za-z]+)\s*(?:\|([^{}]*)|([^{}|]*))\}\}/g;
const QUOTED = /fallback="((?:[^"\\]|\\.)*)"/;

const escaped = (value: string) => value.replaceAll(/["\\]/g, '\\$&');

const unescaped = (value: string) => value.replaceAll(/\\(.)/g, '$1');

const linkValue = (value: string, target: TemplateTarget) =>
  value.replace(IN_LINK, (_whole, name: string, piped?: string, options?: string) => {
    const fallback = piped?.trim() ?? unescaped(QUOTED.exec(options ?? '')?.[1] ?? '');
    const placeholder = BROADCAST_PLACEHOLDERS.find((item) => item === name);

    if (!placeholder) return fallback;

    const path = pathOf(placeholder, target.subject);

    if (path === null) return target.organization;

    return fallback ? `{{${path} fallback="${escaped(fallback)}"}}` : `{{${path}}}`;
  });

const convertAttrs = (attrs: Record<string, unknown>, target: TemplateTarget) =>
  Object.fromEntries(
    Object.entries(attrs).map(([key, value]) => [
      key,
      typeof value === 'string' ? linkValue(value, target) : value,
    ]),
  );

const convertNode = (node: EmailNode, target: TemplateTarget): EmailNode[] => {
  const marks = node.marks?.map((mark) => ({
    ...mark,
    ...(mark.attrs && { attrs: convertAttrs(mark.attrs, target) }),
  }));

  if (node.type === 'variable') {
    const { id, fallback } = node.attrs ?? {};

    return placeholderNodes(
      typeof id === 'string' ? id : '',
      typeof fallback === 'string' ? fallback : '',
      target,
      marks,
    );
  }

  if (node.type === 'text') return typedNodes(node.text ?? '', target, marks);

  return [
    {
      ...node,
      ...(node.attrs && { attrs: convertAttrs(node.attrs, target) }),
      ...(marks && { marks }),
      ...(node.content && {
        content: node.content.flatMap((child) => convertNode(child, target)),
      }),
    },
  ];
};

export const templateDocument = (template: EmailNode, target: TemplateTarget): EmailNode => ({
  ...template,
  content: (template.content ?? []).flatMap((child) => convertNode(child, target)),
});
