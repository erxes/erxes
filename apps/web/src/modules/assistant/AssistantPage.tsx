import { PageContainer, Sheet, Spinner, useMediaQuery } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import {
  type AssistantTab,
  assistantOpenState,
  newChatAction,
  openAgentAction,
  openThreadAction,
} from './assistantState';
import { ChatsRail, RailContent, type RailProps } from './page/ChatsRail';
import { usePageChat } from './page/usePageChat';
import { SidepanelProvider } from './sidepanel/sidepanelContext';
import { useThread } from './useThread';

const cameFrom = z.object({ from: z.string().startsWith('/') });

const ChatArea = lazyNamed(() => import('./page/ChatArea'), 'ChatArea');

/** Back to the page the assistant opened from, with this chat open in the side panel. */
const useBack = (chat: AssistantTab) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [from] = useState(() => cameFrom.safeParse(location.state).data?.from ?? paths.home);
  const setPanelOpen = useSetAtom(assistantOpenState);
  const openThread = useSetAtom(openThreadAction);
  const openAgent = useSetAtom(openAgentAction);
  const newChat = useSetAtom(newChatAction);

  useEffect(() => setPanelOpen(false), [setPanelOpen]);

  return () => {
    if (chat.threadId) openThread(chat.threadId);
    else if (chat.agent) openAgent(chat.agent);
    else newChat();

    void navigate(from);
    setPanelOpen(true);
  };
};

export const AssistantPage = () => {
  const { t } = useTranslation('assistant');
  const pageChat = usePageChat();
  const { chat } = pageChat;
  const thread = useThread(chat.threadId).data;
  const wide = useMediaQuery('(min-width: 768px)');
  const [sheetOpen, setSheetOpen] = useState(false);
  const back = useBack(chat);

  const onDeleted = (threadId: string) => {
    if (threadId === chat.threadId) pageChat.newChat();
  };

  const rail: RailProps = {
    currentId: chat.threadId,
    onDeleted,
    onBack: back,
    onNewChat: () => {
      setSheetOpen(false);
      pageChat.newChat();
    },
    onOpen: () => setSheetOpen(false),
  };

  return (
    <PageContainer className="flex-row">
      {wide ? (
        <ChatsRail {...rail} />
      ) : (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <Sheet.View
            side="left"
            aria-label={t('history', 'Conversations')}
            className="w-72"
            initialFocus
          >
            <RailContent {...rail} focusSearch={false} />
          </Sheet.View>
        </Sheet>
      )}
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center">
            <Spinner />
          </div>
        }
      >
        <SidepanelProvider personal={!thread?.actsAs}>
          <ChatArea
            key={chat.key}
            chat={chat}
            pageChat={pageChat}
            wide={wide}
            onShowChats={() => setSheetOpen(true)}
            onDeleted={onDeleted}
          />
        </SidepanelProvider>
      </Suspense>
    </PageContainer>
  );
};
