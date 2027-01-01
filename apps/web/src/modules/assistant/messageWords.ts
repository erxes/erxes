import type { AssistantMessagePart } from '@erxes/core-contract';
import { z } from 'zod';
import { TextPart } from './toolSteps';
import type { TranscriptRow } from './transcriptRows';
import { withoutUi } from './ui/blocks';

const IdPart = z.object({ type: z.literal('data-id'), data: z.object({ id: z.string() }) });

/** Random, like `crypto.randomUUID`, which a browser has on HTTPS only. */
export const newSentId = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join('');

/** What the chat that sent a message called it. */
export const sentIdOf = (parts: AssistantMessagePart[]) =>
  parts.flatMap((part) => IdPart.safeParse(part).data?.data.id ?? [])[0];

/** What a member wrote in a message. */
export const userText = (parts: AssistantMessagePart[]) =>
  parts
    .flatMap((part) => TextPart.safeParse(part).data?.text ?? [])
    .join('\n\n')
    .trim();

/** What a reply says, without the interfaces it draws. */
export const replyText = (rows: TranscriptRow[]) =>
  rows
    .flatMap((row) => (row.kind === 'text' ? [withoutUi(row.text)] : []))
    .filter(Boolean)
    .join('\n\n')
    .trim();
