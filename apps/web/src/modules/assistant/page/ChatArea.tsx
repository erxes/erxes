import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import type { AssistantTab } from '../assistantState';
import { Conversation } from '../Conversation';
import { useSidepanel } from '../sidepanel/sidepanelContext';
import { SubagentSessionView } from '../SubagentSessionView';
import { useTabTitle, useThread } from '../useThread';
import { CanvasLayout } from './CanvasLayout';
import { ChatHeader } from './ChatHeader';
import type { PageChat } from './usePageChat';

/**
 * The assistant page's open chat under its title. The session of a sub-agent it started opens in
 * the panel beside it, or on a narrow screen in its place.
 */
export const ChatArea = ({
  chat,
  pageChat,
  wide,
  onShowChats,
  onDeleted,
}: {
  chat: AssistantTab;
  pageChat: PageChat;
  wide: boolean;
  onShowChats: () => void;
  onDeleted: (threadId: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const { docked } = useSidepanel();
  const { agent } = useTabTitle(chat);
  const actsAs = useThread(chat.threadId).data?.actsAs ?? undefined;
  const assistant = t('title', 'Assistant');

  if (!docked && chat.threadId && pageChat.sub !== null) {
    return (
      <SubagentSessionView
        key={pageChat.sub}
        threadId={chat.threadId}
        conversationId={pageChat.sub}
        parent={{ name: agent?.name ?? assistant, path: paths.assistantThread(chat.threadId) }}
      />
    );
  }

  return (
    <CanvasLayout
      threadId={chat.threadId}
      actsAs={actsAs}
      agentName={(actsAs && agent?.name) || assistant}
    >
      <ChatHeader chat={chat} onShowChats={wide ? null : onShowChats} onDeleted={onDeleted} />
      <Conversation tab={chat} open onPage onThreadId={pageChat.adopt} onGone={pageChat.newChat} />
    </CanvasLayout>
  );
};
