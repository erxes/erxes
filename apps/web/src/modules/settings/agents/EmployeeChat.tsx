import { useMediaQuery } from 'erxes-ui';
import { useQueryStates } from 'nuqs';
import { Navigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { Conversation } from '~/modules/assistant/Conversation';
import { CanvasLayout } from '~/modules/assistant/page/CanvasLayout';
import { CHAT_LINKS, useChatKey } from '~/modules/assistant/page/usePageChat';
import { SubagentSessionView } from '~/modules/assistant/SubagentSessionView';
import { useThread } from '~/modules/assistant/useThread';
import { useNewEmployeeChat } from './useNewEmployeeChat';

/**
 * A member's chat with an AI employee: the assistant's own chat, acting as the employee. The
 * address names it (`?thread=<id>`), and without one it is blank; `&sub=<conversation>` shows the
 * session of a sub-agent the chat started in its place.
 */
export const EmployeeChat = ({
  agent,
  editableAvatar,
}: {
  agent: TeamAgent;
  editableAvatar: boolean;
}) => {
  const [{ thread: threadId, sub }, setLinks] = useQueryStates(CHAT_LINKS);
  const newChat = useNewEmployeeChat();
  const thread = useThread(threadId).data;
  const wide = useMediaQuery('(min-width: 1024px)');
  const { key, adopt } = useChatKey(threadId, (blankKey) => `${blankKey}:${agent.id}`);

  // Someone else's chat in this one's address: the assistant's page shows any of them.
  if (threadId && thread && thread.actsAs !== agent.userId) {
    const shown =
      sub === null ? paths.assistantThread(threadId) : paths.assistantSubagent(threadId, sub);

    return <Navigate to={shown} replace />;
  }

  if (threadId && sub !== null) {
    return (
      <SubagentSessionView
        key={`${threadId}:${sub}`}
        threadId={threadId}
        conversationId={sub}
        parentName={agent.name}
        parentPath={paths.aiTeam.thread(agent.id, threadId)}
      />
    );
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
          void setLinks({ thread: id, sub: null }, { history: 'replace' });
        }}
        onGone={newChat}
      />
    </CanvasLayout>
  );
};
