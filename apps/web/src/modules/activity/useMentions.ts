import { type KeyboardEvent, type RefObject, useState } from 'react';

interface MentionAt {
  query: string;
  start: number;
}

/** The `@word` being typed at the caret, if any. */
const mentionAt = (text: string, caret: number): MentionAt | null => {
  const match = /(^|\s)@([^\s@[\]]{0,40})$/.exec(text.slice(0, caret));
  const word = match?.[2];

  return word === undefined ? null : { query: word, start: caret - word.length - 1 };
};

export const useMentionInput = <T>({
  body,
  setBody,
  textarea,
}: {
  body: string;
  setBody: (body: string) => void;
  textarea: RefObject<HTMLTextAreaElement | null>;
}) => {
  const [mention, setMention] = useState<MentionAt | null>(null);
  const [highlight, setHighlight] = useState(0);

  const pick = (name: string) => {
    if (!mention) return;

    const caret = textarea.current?.selectionStart ?? body.length;
    const after = body.slice(caret).replace(/^ /, '');

    setBody(`${body.slice(0, mention.start)}@${name} ${after}`);
    setMention(null);
    requestAnimationFrame(() => {
      const position = mention.start + name.length + 2;

      textarea.current?.focus();
      textarea.current?.setSelectionRange(position, position);
    });
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>,
    suggestions: T[],
    onPick: (item: T) => void,
  ) => {
    if (!mention || !suggestions.length) return false;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : suggestions.length - 1;

      setHighlight((index) => (index + step) % suggestions.length);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      const item = suggestions[highlight] ?? suggestions[0];

      if (item) onPick(item);
    } else if (event.key === 'Escape') {
      setMention(null);
    } else {
      return false;
    }

    event.preventDefault();

    return true;
  };

  return {
    query: mention?.query ?? null,
    highlight,
    setHighlight,
    pick,
    onKeyDown,
    /** The text changed: look for an `@word` at the caret. */
    onType: (text: string, caret: number) => {
      setMention(mentionAt(text, caret));
      setHighlight(0);
    },
    close: () => setMention(null),
  };
};

/**
 * `@` mentions of `people` in a text: suggests them for the word at the
 * caret, inserts the picked name and remembers whom the text mentions.
 */
export const useMentions = <T extends { id: string; email: string | null }>({
  people,
  nameOf,
  body,
  setBody,
  initial,
  textarea,
}: {
  people: T[];
  nameOf: (person: T) => string;
  body: string;
  setBody: (body: string) => void;
  initial: string[];
  textarea: RefObject<HTMLTextAreaElement | null>;
}) => {
  const [mentions, setMentions] = useState(initial);
  const input = useMentionInput<T>({ body, setBody, textarea });
  const query = input.query?.toLowerCase();

  const suggestions =
    query === undefined
      ? []
      : people
          .filter((person) =>
            `${nameOf(person)} ${person.email ?? ''}`.toLowerCase().includes(query),
          )
          .slice(0, 6);

  const pick = (person: T) => {
    input.pick(nameOf(person));
    setMentions((current) => (current.includes(person.id) ? current : [...current, person.id]));
  };

  return {
    suggestions,
    highlight: input.highlight,
    pick,
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) =>
      input.onKeyDown(event, suggestions, pick),
    onType: input.onType,
    close: input.close,
    mentions,
    /** Only the people still named in the text. */
    mentionsIn: (text: string) =>
      mentions.filter((id) => {
        const person = people.find((item) => item.id === id);

        return person ? text.includes(`@${nameOf(person)}`) : false;
      }),
    reset: () => setMentions([]),
  };
};
