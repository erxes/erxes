import { atom, useAtomValue, useSetAtom } from 'jotai';
import { parseAsString, useQueryStates } from 'nuqs';
import { useState } from 'react';
import { type AssistantTab, ChatAgentRef, wantComposerFocus } from '../assistantState';

const LINKS = { thread: parseAsString, agent: parseAsString, instance: parseAsString };

const blankKeyState = atom(crypto.randomUUID());

/**
 * The key a page's chat is drawn under. A blank chat that gets its thread keeps the blank's key
 * (`adopt`), so it carries on in place while the address starts naming it.
 */
export const useChatKey = (threadId: string | null, blankOf = (blankKey: string) => blankKey) => {
  const blankKey = useAtomValue(blankKeyState);
  const [adopted, setAdopted] = useState<Record<string, string>>({});
  const key = threadId ? (adopted[threadId] ?? threadId) : blankOf(blankKey);

  return {
    key,
    adopt: (id: string) => setAdopted((current) => ({ ...current, [id]: key })),
  };
};

/** Makes the page's next blank chat a fresh one, with the cursor in its box. */
export const useFreshBlank = () => {
  const setBlankKey = useSetAtom(blankKeyState);

  return () => {
    wantComposerFocus();
    setBlankKey(crypto.randomUUID());
  };
};

export const useNewPageChat = () => {
  const [, setLinks] = useQueryStates(LINKS);
  const freshBlank = useFreshBlank();

  return () => {
    freshBlank();
    void setLinks(null, { history: 'push' });
  };
};

/**
 * The page's one chat, named by the address: `?thread=<id>`, or a blank chat, with a plugin's
 * agent when `?agent=<plugin>.<key>&instance=<id>`.
 */
export const usePageChat = () => {
  const [links, setLinks] = useQueryStates(LINKS);
  const newChat = useNewPageChat();
  const threadId = links.thread;
  const [plugin, agentKey] = links.agent?.split('.') ?? [];

  const agent = threadId
    ? undefined
    : ChatAgentRef.safeParse({ plugin, agentKey, instance: links.instance }).data;

  const { key, adopt } = useChatKey(threadId, (blankKey) =>
    agent ? `${blankKey}:${plugin}.${agentKey}:${agent.instance}` : blankKey,
  );

  const chat: AssistantTab = agent ? { key, threadId, agent } : { key, threadId };

  return {
    chat,
    adopt: (id: string) => {
      adopt(id);
      void setLinks({ thread: id, agent: null, instance: null }, { history: 'replace' });
    },
    newChat,
  };
};

export type PageChat = ReturnType<typeof usePageChat>;
