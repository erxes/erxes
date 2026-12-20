import { useMediaQuery } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { Navigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { Conversation } from '~/modules/assistant/Conversation';
import { CanvasLayout } from '~/modules/assistant/page/CanvasLayout';
import { useChatKey } from '~/modules/assistant/page/usePageChat';
import { useThread } from '~/modules/assistant/useThread';
import { useNewEmployeeChat } from './useNewEmployeeChat';

/**
 * A member's chat with an AI employee: the assistant's own chat, acting as the employee. The
 * address names it (`?thread=<id>`), and without one it is blank.
 */
export const EmployeeChat = ({
  agent,
  editableAvatar,
}: {
  agent: TeamAgent;
  editableAvatar: boolean;
}) => {
  const [threadId, setThreadId] = useQueryState('thread');
  const newChat = useNewEmployeeChat();
  const thread = useThread(threadId).data;
  const wide = useMediaQuery('(min-width: 1024px)');
  const { key, adopt } = useChatKey(threadId, (blankKey) => `${blankKey}:${agent.id}`);

  // Someone else's chat in this one's address: the assistant's page shows any of them.
  if (threadId && thread && thread.actsAs !== agent.userId) {
    return <Navigate to={paths.assistantThread(threadId)} replace />;
  }

  return (
    <CanvasLayout key={key} threadId={threadId} wide={wide}>
      <Conversation
        tab={{ key, threadId, actsAs: agent.userId }}
        open
        onPage
        teamAgent={agent}
        editableAvatar={editableAvatar}
        onThreadId={(id) => {
          adopt(id);
          void setThreadId(id, { history: 'replace' });
        }}
        onGone={newChat}
      />
    </CanvasLayout>
  );
};
