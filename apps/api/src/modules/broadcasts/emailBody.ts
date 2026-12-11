import type { BroadcastChannel, Db, EmailNode } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { renderDocument } from '~/modules/email/document';
import { appLink } from '~/modules/email/email';

/** A field as the `{{ name | fallback }}` placeholder each copy fills with its customer's value. */
const toPlaceholder = ({ variable, fallback }: { variable: string; fallback?: string }) =>
  fallback?.trim() ? `{{ ${variable} | ${fallback.trim()} }}` : `{{ ${variable} }}`;

const refuse = (field: 'body' | 'content', message: string) =>
  fail('INVALID_INPUT', message, { issues: [{ path: [field], message }] });

/**
 * The columns a broadcast's content writes. SMS keeps its text in `body`. An email keeps
 * the editor's document in `content`, rendered here into `html` and its text part (`body`),
 * so no HTML a client wrote is ever sent.
 */
export const contentColumns = async (
  client: Db,
  channel: BroadcastChannel,
  changes: { body?: string; content?: EmailNode | null },
) => {
  if (channel === 'sms') {
    if (changes.content) throw refuse('content', 'An SMS is text: send it as body');

    return changes.body === undefined ? {} : { body: changes.body };
  }

  if (changes.body) throw refuse('body', 'An email’s text comes from its content');

  if (changes.content === undefined) return {};

  return {
    content: changes.content,
    ...(await renderDocument(changes.content, await appLink(client, ''), toPlaceholder)),
  };
};
