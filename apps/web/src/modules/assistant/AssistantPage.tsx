import { PageContainer, Spinner } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { lazyNamed } from '~/lib/lazyNamed';
import {
  type AssistantTab,
  assistantOpenState,
  newChatAction,
  openAgentAction,
  openThreadAction,
} from './assistantState';
import { usePageChat } from './page/usePageChat';
import { SidepanelProvider } from './sidepanel/sidepanelContext';

const cameFrom = z.object({ from: z.string().startsWith('/') });

const ChatArea = lazyNamed(() => import('./page/ChatArea'), 'ChatArea');

/** Back to the page the side panel opened this one from, with this chat in the panel again. */
const useBack = (chat: AssistantTab) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [from] = useState(() => cameFrom.safeParse(location.state).data?.from ?? null);
  const setPanelOpen = useSetAtom(assistantOpenState);
  const openThread = useSetAtom(openThreadAction);
  const openAgent = useSetAtom(openAgentAction);
  const newChat = useSetAtom(newChatAction);

  useEffect(() => setPanelOpen(false), [setPanelOpen]);

  if (from === null) return null;

  return () => {
    if (chat.threadId) openThread(chat.threadId);
    else if (chat.agent) openAgent(chat.agent);
    else newChat();

    void navigate(from);
    setPanelOpen(true);
  };
};

/** The assistant's own page, inside Home's shell: the open chat, its others under its header. */
export const AssistantPage = () => {
  const pageChat = usePageChat();
  const { chat } = pageChat;
  const back = useBack(chat);

  return (
    <PageContainer className="flex-row">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center">
            <Spinner />
          </div>
        }
      >
        <SidepanelProvider>
          <ChatArea
            key={chat.key}
            chat={chat}
            pageChat={pageChat}
            onBack={back}
            onDeleted={(threadId) => {
              if (threadId === chat.threadId) pageChat.newChat();
            }}
          />
        </SidepanelProvider>
      </Suspense>
    </PageContainer>
  );
};
