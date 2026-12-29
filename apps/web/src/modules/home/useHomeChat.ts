import { useSetAtom } from 'jotai';
import { parseAsString, useQueryState } from 'nuqs';
import { startTransition, useState } from 'react';
import { type AssistantTab, assistantAskState, blankTab } from '~/modules/assistant/assistantState';
import type { ComposerMessage } from '~/modules/assistant/Composer';
import { useCan } from '~/modules/auth/session';

/**
 * The chat Home shows, or null before the member asks. The address names it (`?chat=<thread>`),
 * so the browser's back leads to an empty Home and a reload keeps the chat.
 */
export const useHomeChat = () => {
  const allowed = useCan()('assistant.chat');
  const [threadId, setThreadId] = useQueryState('chat', parseAsString);
  const [started, setStarted] = useState<AssistantTab | null>(null);
  const setAsk = useSetAtom(assistantAskState);

  // A chat started here keeps its key as it gets its thread, so it carries on in place.
  const chat = started?.threadId === threadId ? started : threadId && { key: threadId, threadId };

  const ask = ({ text, mentions, files }: ComposerMessage, actsAs: string | undefined) => {
    const tab = { ...blankTab(), actsAs };

    setAsk({ text, mentions, files, tab: tab.key });
    // Home stays until the chat can draw, with no blank between them.
    startTransition(() => setStarted(tab));
  };

  return {
    chat: allowed && chat ? chat : null,
    ask: allowed ? ask : null,
    adopt: (id: string) => {
      setStarted((tab) => tab && { ...tab, threadId: id });
      void setThreadId(id, { history: 'push' });
    },
    startOver: () => {
      setStarted(null);
      void setThreadId(null, { history: 'push' });
    },
  };
};
