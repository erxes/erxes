import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import type { AssistantTab } from '../assistantState';
import { Conversation } from '../Conversation';
import { useChatEmployee } from '../sharedChat';
import { useSidepanel } from '../sidepanel/sidepanelContext';
import { SubagentSessionView } from '../SubagentSessionView';
import { useTabTitle } from '../useThread';
import { CanvasLayout } from './CanvasLayout';
import { ChatHeader } from './ChatHeader';
import { ChatsMenu } from './ChatsMenu';
import type { PageChat } from './usePageChat';

/**
 * The assistant page's open chat under its title. The session of a sub-agent it started opens in
 * the panel beside it, or on a narrow screen in its place.
 */
export const ChatArea = ({
  chat,
  pageChat,
  onBack,
  onDeleted,
}: {
  chat: AssistantTab;
  pageChat: PageChat;
  onBack: (() => void) | null;
  onDeleted: (threadId: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const { docked } = useSidepanel();
  const info = useTabTitle(chat);
  const actsAs = info.thread?.actsAs ?? undefined;
  const employee = useChatEmployee(actsAs);
  const assistant = t('title', 'Assistant');

  if (!docked && chat.threadId && pageChat.sub !== null) {
    return (
      <SubagentSessionView
        key={pageChat.sub}
        threadId={chat.threadId}
        conversationId={pageChat.sub}
        parent={{
          name: employee?.name ?? info.agent?.name ?? assistant,
          path: paths.assistantThread(chat.threadId),
        }}
      />
    );
  }

  return (
    <CanvasLayout threadId={chat.threadId} actsAs={actsAs} agentName={employee?.name ?? assistant}>
      <ChatHeader
        info={info}
        employee={employee}
        start={
          <ChatsMenu
            currentId={chat.threadId}
            onBack={onBack}
            onNewChat={pageChat.newChat}
            onDeleted={onDeleted}
          />
        }
        onDeleted={onDeleted}
      />
      <Conversation tab={chat} open onPage onThreadId={pageChat.adopt} onGone={pageChat.newChat} />
    </CanvasLayout>
  );
};
