import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import type { AssistantTab } from '../assistantState';
import { Conversation } from '../Conversation';
import { SubagentSessionView } from '../SubagentSessionView';
import { useTabTitle } from '../useThread';
import { CanvasLayout } from './CanvasLayout';
import { ChatHeader } from './ChatHeader';
import type { PageChat } from './usePageChat';

/** The assistant page's open chat under its title, or the session of a sub-agent it started. */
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
  const { agent } = useTabTitle(chat);

  if (chat.threadId && pageChat.sub !== null) {
    return (
      <SubagentSessionView
        key={pageChat.sub}
        threadId={chat.threadId}
        conversationId={pageChat.sub}
        parentName={agent?.name ?? t('title', 'Assistant')}
        parentPath={paths.assistantThread(chat.threadId)}
      />
    );
  }

  return (
    <CanvasLayout threadId={chat.threadId} wide={wide}>
      <ChatHeader chat={chat} onShowChats={wide ? null : onShowChats} onDeleted={onDeleted} />
      <Conversation tab={chat} open onPage onThreadId={pageChat.adopt} onGone={pageChat.newChat} />
    </CanvasLayout>
  );
};
