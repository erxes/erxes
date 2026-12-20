import { IconChevronRight } from '@tabler/icons-react';
import { Collapsible, Sidebar } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useActiveSubagents } from '~/modules/assistant/useSubagents';
import { LiveDot } from '~/modules/assistant/works/AgentSteps';
import { HOME_NS } from '../i18n';

const Dot = () => (
  <span className="flex size-4 shrink-0 items-center justify-center">
    <LiveDot />
  </span>
);

/**
 * Under the assistant (`actsAs` null) or an AI employee in the rail: the temporary sub-agents at
 * work in the member's chats with it, each opening its live session. Gone once all have ended.
 */
export const WorkingSubagents = ({
  actsAs,
  agentId,
}: {
  actsAs: string | null;
  /** The AI employee whose page a session opens on; the assistant's page without one. */
  agentId?: string | undefined;
}) => {
  const { t } = useTranslation(HOME_NS);
  const { pathname, search } = useLocation();
  const working = (useActiveSubagents().data ?? []).filter((row) => row.actsAs === actsAs);

  if (!working.length) return null;

  return (
    <Collapsible className="ml-6">
      <Sidebar.SubButton size="sm" render={<Collapsible.Trigger />}>
        <Dot />
        <IconChevronRight
          aria-hidden
          className="transition-transform in-data-panel-open:rotate-90"
        />
        <span>{t('rail.subagents', { count: working.length })}</span>
      </Sidebar.SubButton>
      <Collapsible.Panel>
        <Sidebar.Sub ruled>
          {working.map(({ id, threadId, conversationId, title }) => {
            const to =
              agentId === undefined
                ? paths.assistantSubagent(threadId, conversationId)
                : paths.aiTeam.subagent(agentId, threadId, conversationId);

            return (
              <Sidebar.SubItem key={id}>
                <Sidebar.SubButton
                  size="sm"
                  isActive={`${pathname}${search}` === to}
                  render={<Link to={to} title={title} />}
                >
                  <Dot />
                  <span>{title}</span>
                </Sidebar.SubButton>
              </Sidebar.SubItem>
            );
          })}
        </Sidebar.Sub>
      </Collapsible.Panel>
    </Collapsible>
  );
};
