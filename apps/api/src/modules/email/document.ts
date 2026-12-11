import { CORE_API_PREFIX } from '@erxes/core-contract';
import type { EmailNode } from '@erxes/core-db';
import { render, renderText } from '@maily-to/render';
import { is } from '@maily-to/shared';
import { fail } from '~/http/errors';

/** Where the editor's pictures live: core's path, which a mail client needs in full. */
const PUBLIC_FILES = `${CORE_API_PREFIX}/files/public/`;

const PICTURE_ATTRS = ['src', 'image'];

/** The document with core's own picture paths made full addresses under `origin`. */
const withOrigin = (node: EmailNode, origin: string): EmailNode => {
  const attrs = node.attrs && { ...node.attrs };

  for (const key of PICTURE_ATTRS) {
    const value = attrs?.[key];

    if (attrs && typeof value === 'string' && value.startsWith(PUBLIC_FILES)) {
      attrs[key] = `${origin}${value}`;
    }
  }

  return {
    ...node,
    ...(attrs && { attrs }),
    ...(node.content && { content: node.content.map((child) => withOrigin(child, origin)) }),
  };
};

/** Nodes that show something by themselves, without any text. */
const SHOWN = new Set(['variable', 'image', 'inlineImage', 'button', 'horizontalRule', 'linkCard']);

/** Whether the document holds anything to send: text, a field, a picture, a button … */
export const hasEmailContent = (node: EmailNode): boolean =>
  SHOWN.has(node.type) ||
  Boolean(node.text?.trim()) ||
  (node.content ?? []).some((child) => hasEmailContent(child));

type Field = { variable: string; fallback?: string };

/**
 * The email editor's document as HTML and its plain-text part (`body`), with each field as
 * `writeField` writes it. An empty document sends nothing.
 */
export const renderDocument = async (
  content: EmailNode | null,
  origin: string,
  writeField: (field: Field) => string,
) => {
  if (!content || !hasEmailContent(content)) return { html: null, body: '' };

  const document = withOrigin(content, origin);

  if (!is.node(document)) {
    const message = 'The email’s content is not a document';

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['content'], message }] });
  }

  const config = { variableFormatter: writeField };
  const [html, body] = await Promise.all([render(document, config), renderText(document, config)]);

  return { html, body: body.trim() };
};
