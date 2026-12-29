import { z } from 'zod';
import { hasUi, withoutUi } from './ui/blocks';

/** How core's message starts when it asks the model to redo an interface it could not draw. */
const UI_CHECK = '[UI check]';

/** How core's message starts when it asks the model to rewrite an over-limit reply concisely. */
const WORD_LIMIT = '[Word limit]';

const Check = z.object({ role: z.literal('user'), content: z.string().startsWith(UI_CHECK) });
const WordLimit = z.object({ role: z.literal('user'), content: z.string().startsWith(WORD_LIMIT) });

export const asksForFix = (message: unknown) => Check.safeParse(message).success;

export const asksForShorten = (message: unknown) => WordLimit.safeParse(message).success;

interface Said {
  content: { type: string; text?: string }[];
}

const draws = ({ content }: Said) => content.some(({ text }) => text !== undefined && hasUi(text));

const hasText = ({ content }: Said) =>
  content.some(({ text }) => text !== undefined && text.trim().length > 0);

/**
 * Applies core's self-correction checks to one assistant turn:
 * - `[Word limit]` at `replacedAt`: once a concise rewrite arrives, hides text from the prior
 *   verbose message (keeping any tool calls/artifacts intact).
 * - `[UI check]` at `checkedAt`: once a repaired `<a2ui>` block arrives, replaces the broken block
 *   while keeping the prior message's prose.
 */
export const withFix = <Message extends Said>(
  messages: Message[],
  checkedAt: number | null,
  replacedAt: number | null = null,
) => {
  let next = messages;

  if (replacedAt !== null && next.slice(replacedAt).some(hasText)) {
    next = next.map((message, index) =>
      index === replacedAt - 1
        ? {
            ...message,
            content: message.content.map((part) =>
              part.text === undefined ? part : { ...part, text: '' },
            ),
          }
        : message,
    );
  }

  if (checkedAt !== null && next.slice(checkedAt).some(draws)) {
    next = next.map((message, index) =>
      index === checkedAt - 1
        ? {
            ...message,
            content: message.content.map((part) =>
              part.text === undefined ? part : { ...part, text: withoutUi(part.text) },
            ),
          }
        : message,
    );
  }

  return next;
};
