import type { AssistantMessagePart } from '@erxes/core-contract';
import { z } from 'zod';
import { memberSide } from './memberSide';
import { userText } from './messageWords';

/** What a waiting message is called among all the messages of its chat. */
export const waitingKey = (id: number) => `waiting-${id}`;

/** `pi.inbox`: what was sent while a reply is being written, until the reply reads it. */
const Inbox = z.object({
  items: z.array(
    z.object({
      id: z.number(),
      mode: z.string(),
      entry: z.object({ kind: z.string(), data: z.unknown().optional() }).optional(),
    }),
  ),
});

/** When a waiting message is read: after the reply's current step, or once the reply ends. */
export type WhenBusy = 'steer' | 'followUp';

export interface WaitingMessage {
  /** Its id to take it back by; null while it is on its way to the server. */
  id: number | null;
  parts: AssistantMessagePart[];
  when: WhenBusy;
}

/** The members' messages that wait in a conversation, in the order the reply reads them. */
export const waitingIn = (docs: Readonly<Record<string, unknown>>): WaitingMessage[] =>
  (Inbox.safeParse(docs['pi.inbox']).data?.items ?? []).flatMap(({ id, mode, entry }) => {
    const side = entry && memberSide(entry);

    return side && side.postedBy === null
      ? [{ id, parts: side.parts, when: mode === 'steer' ? 'steer' : 'followUp' }]
      : [];
  });

const Sent = z.object({ type: z.literal('data-sender'), data: z.object({ id: z.string() }) });

/** Whether a member wrote a message; one that names no one is theirs. */
export const isBy = (userId: string, parts: AssistantMessagePart[]) =>
  parts.every((part) => (Sent.safeParse(part).data?.data.id ?? userId) === userId);

/** The words of the waiting messages a member wrote. */
export const wordsBy = (userId: string, waiting: WaitingMessage[]) =>
  waiting
    .filter(({ parts }) => isBy(userId, parts))
    .map(({ parts }) => userText(parts))
    .filter(Boolean)
    .join('\n\n');

/** The member sent it to join a reply being written, so the reply before it ends there on purpose. */
export const isSteer = (parts: AssistantMessagePart[]) =>
  parts.some(({ type }) => type === 'data-steer');
