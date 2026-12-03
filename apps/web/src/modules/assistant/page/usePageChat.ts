import { parseAsString, useQueryStates } from 'nuqs';
import { useState } from 'react';
import { type AssistantTab, ChatAgentRef, wantComposerFocus } from '../assistantState';

const LINKS = { thread: parseAsString, agent: parseAsString, instance: parseAsString };

/**
 * The page's one chat, named by the address: `?thread=<id>`, or a blank chat, with a plugin's
 * agent when `?agent=<plugin>.<key>&instance=<id>`. A blank chat that gets its thread keeps its
 * key, so it carries on in place while the address starts naming it.
 */
export const usePageChat = () => {
  const [links, setLinks] = useQueryStates(LINKS);
  const [blankKey, setBlankKey] = useState(() => crypto.randomUUID());
  const [adopted, setAdopted] = useState<Record<string, string>>({});
  const threadId = links.thread;
  const [plugin, agentKey] = links.agent?.split('.') ?? [];

  const agent = threadId
    ? undefined
    : ChatAgentRef.safeParse({ plugin, agentKey, instance: links.instance }).data;

  const blank = agent ? `${blankKey}:${plugin}.${agentKey}:${agent.instance}` : blankKey;
  const key = threadId ? (adopted[threadId] ?? threadId) : blank;
  const chat: AssistantTab = agent ? { key, threadId, agent } : { key, threadId };

  return {
    chat,
    adopt: (id: string) => {
      setAdopted((current) => ({ ...current, [id]: key }));
      void setLinks({ thread: id, agent: null, instance: null }, { history: 'replace' });
    },
    newChat: () => {
      wantComposerFocus();
      setBlankKey(crypto.randomUUID());
      void setLinks(null, { history: 'push' });
    },
  };
};

export type PageChat = ReturnType<typeof usePageChat>;
