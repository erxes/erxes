import { IconArrowUpRight } from '@tabler/icons-react';
import { buttonVariants, cn } from 'erxes-ui';
import { createContext, type ReactNode, use } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';

type SessionPath = (conversationId: number) => string;

const SessionPathContext = createContext<SessionPath | null>(null);

export const SubagentSessions = ({
  threadId,
  children,
}: {
  threadId: string | null;
  children?: ReactNode;
}) => {
  const pathOf: SessionPath | null =
    threadId === null
      ? null
      : (conversationId) => paths.assistantSubagent(threadId, conversationId);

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
