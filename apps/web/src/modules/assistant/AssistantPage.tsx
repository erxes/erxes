import { PageContainer, Resizable, Sheet, Spinner, stored, useMediaQuery } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { ArtifactCanvasContext } from './artifacts/canvasContext';
import {
  type AssistantTab,
  assistantOpenState,
  newChatAction,
  openAgentAction,
  openThreadAction,
} from './assistantState';
import { ChatHeader } from './page/ChatHeader';
import { ChatsRail, RailContent, type RailProps } from './page/ChatsRail';
import { useCanvas } from './page/useCanvas';
import { type PageChat, usePageChat } from './page/usePageChat';
import { type ThreadActionsApi, useThreadActions } from './ThreadActions';

const cameFrom = z.object({ from: z.string().startsWith('/') });

const Conversation = lazyNamed(() => import('./Conversation'), 'Conversation');

const ArtifactCanvas = lazyNamed(() => import('./artifacts/ArtifactCanvas'), 'ArtifactCanvas');

const CANVAS = { min: 25, max: 75 };

const canvasSizeState = stored({
  key: 'erxes:assistant:canvas-size',
  schema: z.number().min(CANVAS.min).max(CANVAS.max),
  initial: 50,
});

const Loading = () => (
  <div className="flex flex-1 items-center justify-center">
    <Spinner />
  </div>
);

const ChatArea = ({
  chat,
  pageChat,
  wide,
  actions,
  onShowChats,
  onDeleted,
}: {
  chat: AssistantTab;
  pageChat: PageChat;
  wide: boolean;
  actions: ThreadActionsApi;
  onShowChats: () => void;
  onDeleted: (threadId: string) => void;
}) => {
  const canvas = useCanvas(chat.threadId);
  const [size, setSize] = useAtom(canvasSizeState);
  const control = wide ? { shown: canvas.shown?.key ?? null, show: canvas.show } : null;

  return (
    <ArtifactCanvasContext value={control}>
      <Resizable.PanelGroup
        orientation="horizontal"
        className="min-w-0 flex-1"
        onLayoutChanged={(layout) => {
          const canvasSize = layout.canvas;

          if (canvasSize !== undefined) {
            setSize(Math.min(CANVAS.max, Math.max(CANVAS.min, Math.round(canvasSize))));
          }
        }}
      >
        <Resizable.Panel id="chat" minSize="30">
          <div className="flex size-full min-w-0 flex-col">
            <ChatHeader
              chat={chat}
              actions={actions}
              onShowChats={wide ? null : onShowChats}
              onDeleted={onDeleted}
            />
            <Suspense fallback={<Loading />}>
              <Conversation
                tab={chat}
                open
                onPage
                onThreadId={pageChat.adopt}
                onGone={pageChat.newChat}
              />
            </Suspense>
          </div>
        </Resizable.Panel>
        {control && canvas.shown && (
          <>
            <Resizable.Handle withHandle />
            <Resizable.Panel
              id="canvas"
              defaultSize={`${size}`}
              minSize={`${CANVAS.min}`}
              maxSize={`${CANVAS.max}`}
            >
              <Suspense fallback={<Loading />}>
                <ArtifactCanvas
                  files={canvas.files}
                  shown={canvas.shown}
                  onShow={canvas.show}
                  onClose={canvas.close}
                />
              </Suspense>
            </Resizable.Panel>
          </>
        )}
      </Resizable.PanelGroup>
    </ArtifactCanvasContext>
  );
};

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
  const wide = useMediaQuery('(min-width: 768px)');
  const [sheetOpen, setSheetOpen] = useState(false);
  const back = useBack(chat);

  const onDeleted = (threadId: string) => {
    if (threadId === chat.threadId) pageChat.newChat();
  };

  const actions = useThreadActions(onDeleted);

  const rail: RailProps = {
    currentId: chat.threadId,
    actions,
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
      <ChatArea
        key={chat.key}
        chat={chat}
        pageChat={pageChat}
        wide={wide}
        actions={actions}
        onShowChats={() => setSheetOpen(true)}
        onDeleted={onDeleted}
      />
    </PageContainer>
  );
};
