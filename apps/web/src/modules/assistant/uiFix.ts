import { z } from 'zod';
import { hasUi, withoutUi } from './ui/blocks';

/** How core's message starts when it asks the model to redo an interface it could not draw. */
const UI_CHECK = '[UI check]';

const Check = z.object({ role: z.literal('user'), content: z.string().startsWith(UI_CHECK) });

export const asksForFix = (message: unknown) => Check.safeParse(message).success;

interface Said {
  content: { type: string; text?: string }[];
}

const draws = ({ content }: Said) => content.some(({ text }) => text !== undefined && hasUi(text));

/**
 * A reply whose interface was asked for again after its first `checkedAt` messages: once the new one
 * comes, it takes the place of every block in the message that failed, whose prose stays.
 */
export const withFix = <Message extends Said>(messages: Message[], checkedAt: number | null) => {
  if (checkedAt === null || !messages.slice(checkedAt).some(draws)) return messages;

  return messages.map((message, index) =>
    index === checkedAt - 1
      ? {
          ...message,
          content: message.content.map((part) =>
            part.text === undefined ? part : { ...part, text: withoutUi(part.text) },
          ),
        }
      : message,
  );
};
