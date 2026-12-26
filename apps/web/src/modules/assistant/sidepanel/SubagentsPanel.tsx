import { IconGitBranch } from '@tabler/icons-react';
import { Empty, ScrollArea, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { SubagentStatus } from '../SubagentStatus';
import { useChatSubagents } from '../useSubagents';
import { useSidepanel } from './sidepanelContext';
import { subagentTab } from './sidepanelTabModel';

const NoSubagents = () => {
  const { t } = useTranslation('assistant');

  return (
    <Empty size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconGitBranch />
        </Empty.Media>
        <Empty.Title>{t('sidepanel.no-subagents', 'No sub-agents yet')}</Empty.Title>
        <Empty.Description>
          {t(
            'sidepanel.no-subagents-text',
            'When this chat hands part of its work to a temporary sub-agent, you can follow it here.',
          )}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};

/** The temporary sub-agents of the chat, the latest first, each opening its live session. */
export const SubagentsPanel = ({ threadId }: { threadId: string | null }) => {
  const { t } = useTranslation('assistant');
  const { relative } = useFormat();
  const { show } = useSidepanel();
  const subagents = useChatSubagents(threadId);

  if (threadId === null) return <NoSubagents />;

  return (
    <QueryState query={subagents} isEmpty={(rows) => rows.length === 0} empty={<NoSubagents />}>
      {(rows) => (
        <ScrollArea className="min-h-0 flex-1" fitWidth>
          <ul aria-label={t('sidepanel.subagents', 'Sub-agents')} className="flex flex-col p-2">
            {rows.map(({ id, conversationId, title, status, updatedAt }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => show(subagentTab(threadId, conversationId))}
                  className="flex w-full min-w-0 cursor-pointer flex-col gap-1 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:shadow-focus"
                >
                  <span className="w-full truncate text-sm font-medium">{title}</span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <SubagentStatus status={status} />
                    <span aria-hidden>·</span>
                    <time dateTime={updatedAt}>{relative(updatedAt)}</time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </QueryState>
  );
};
