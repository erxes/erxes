import {
  AutomationEmailDocument,
  EMAIL_LINK_ATTRS,
  EMAIL_PICTURE_ATTRS,
  isEmailLink,
  isEmailPicture,
} from '@erxes/core-contract';
import type { EmailNode } from '@erxes/core-db';
import { hasEmailContent } from '~/modules/email/document';
import { replaceExpressions } from './templates';

type Fill = (expression: string, fallback: string, kind: 'text' | 'attr') => string;

type Attrs = NonNullable<EmailNode['attrs']>;

const LINK_OPTIONS = /(?:\s+[A-Za-z]+=(?:"(?:[^"\\]|\\.)*"|true|false))+$/;
const LINK_FALLBACK = /\sfallback="((?:[^"\\]|\\.)*)"/;

/** Attributes that carry human-readable copy (button labels, alt text), not URLs or machine values. */
const EMAIL_TEXT_ATTRS: readonly string[] = ['text', 'alt', 'title'];

const fillAttr = (value: string, fill: Fill, kind: 'text' | 'attr') =>
  replaceExpressions(value, (written) => {
    const options = LINK_OPTIONS.exec(written)?.[0] ?? '';
    const fallback = LINK_FALLBACK.exec(options)?.[1]?.replace(/\\(.)/g, '$1') ?? '';

    return fill(written.slice(0, written.length - options.length), fallback, kind);
  });

const fillAttrs = (attrs: Attrs, fill: Fill): Attrs =>
  Object.fromEntries(
    Object.entries(attrs).map(([key, value]) => {
      if (typeof value !== 'string' || !value.includes('{{')) return [key, value];

      const filled = fillAttr(value, fill, EMAIL_TEXT_ATTRS.includes(key) ? 'text' : 'attr');

      const allowed =
        (!EMAIL_LINK_ATTRS.includes(key) || isEmailLink(filled)) &&
        (!EMAIL_PICTURE_ATTRS.includes(key) || isEmailPicture(filled));

      return [key, allowed ? filled : ''];
    }),
  );

const textNodes = (text: string, marks: EmailNode['marks']): EmailNode[] =>
  text
    .split('\n')
    .flatMap((line, index) => [
      ...(index ? [{ type: 'hardBreak' }] : []),
      ...(line ? [{ type: 'text', text: line, ...(marks && { marks }) }] : []),
    ]);

const fillNode = (node: EmailNode, fill: Fill): EmailNode[] => {
  const marks = node.marks?.map((mark) => ({
    ...mark,
    ...(mark.attrs && { attrs: fillAttrs(mark.attrs, fill) }),
  }));

  if (node.type === 'variable') {
    const { id, fallback } = node.attrs ?? {};

    return textNodes(
      fill(typeof id === 'string' ? id : '', typeof fallback === 'string' ? fallback : '', 'text'),
      marks,
    );
  }

  if (node.type === 'text') {
    const text = replaceExpressions(node.text ?? '', (expression) => fill(expression, '', 'text'));

    return textNodes(text, marks);
  }

  return [
    {
      ...node,
      ...(node.attrs && { attrs: fillAttrs(node.attrs, fill) }),
      ...(marks && { marks }),
      ...(node.content && { content: node.content.flatMap((child) => fillNode(child, fill)) }),
    },
  ];
};

export const fillDocument = (document: EmailNode, fill: Fill): EmailNode => ({
  ...document,
  content: (document.content ?? []).flatMap((child) => fillNode(child, fill)),
});

export const placeholdersIn = (document: EmailNode) => {
  const placeholders: string[] = [];

  fillDocument(document, (expression) => {
    placeholders.push(`{{${expression}}}`);

    return '';
  });

  return placeholders;
};

export const isDocument = (value: unknown) => typeof value === 'object' && value !== null;

const MESSAGE_MAX = 20_000;

export const messageProblems = (value: unknown) => {
  if (typeof value === 'string')
    return value.length > MESSAGE_MAX ? ['the message: at most 20,000 characters'] : [];

  if (!isDocument(value)) return [];

  const parsed = AutomationEmailDocument.safeParse(value);

  if (!parsed.success) return parsed.error.issues.map(({ message }) => `the message: ${message}`);

  return hasEmailContent(parsed.data) ? [] : ['Message is required'];
};
