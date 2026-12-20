import { IconArrowUpRight } from '@tabler/icons-react';
import { buttonVariants, cn } from 'erxes-ui';
import { createContext, type ReactNode, use } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';

type SessionPath = (conversationId: number) => string;

const SessionPathContext = createContext<SessionPath | null>(null);

/** Says where the sessions of a chat's sub-agents open: on its AI employee's page, or the assistant's. */
export const SubagentSessions = ({
  threadId,
  agentId,
  children,
}: {
  threadId: string | null;
  /** The AI employee whose page the chat is on. */
  agentId: string | undefined;
  children?: ReactNode;
}) => {
  const pathOf: SessionPath | null =
    threadId === null
      ? null
      : (conversationId) =>
          agentId === undefined
            ? paths.assistantSubagent(threadId, conversationId)
            : paths.aiTeam.subagent(agentId, threadId, conversationId);

  return <SessionPathContext value={pathOf}>{children}</SessionPathContext>;
};

/** From the step that started a sub-agent to its own live session. */
export const SubagentLink = ({ conversationId }: { conversationId: number | null }) => {
  const { t } = useTranslation('assistant');
  const pathOf = use(SessionPathContext);

  if (conversationId === null || !pathOf) return null;

  return (
    <Link
      to={pathOf(conversationId)}
      className={cn(
        buttonVariants({ variant: 'ghost', tone: 'muted', size: 'sm' }),
        'shrink-0 text-xs',
      )}
    >
      {t('subagent.open', 'Open session')}
      <IconArrowUpRight aria-hidden className="size-3" />
    </Link>
  );
};
