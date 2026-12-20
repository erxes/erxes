import type { AssistantTab } from '../assistantState';
import { Conversation } from '../Conversation';
import { CanvasLayout } from './CanvasLayout';
import { ChatHeader } from './ChatHeader';
import type { PageChat } from './usePageChat';

/** The assistant page's open chat under its title. */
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
}) => (
  <CanvasLayout threadId={chat.threadId} wide={wide}>
    <ChatHeader chat={chat} onShowChats={wide ? null : onShowChats} onDeleted={onDeleted} />
    <Conversation tab={chat} open onPage onThreadId={pageChat.adopt} onGone={pageChat.newChat} />
  </CanvasLayout>
);
