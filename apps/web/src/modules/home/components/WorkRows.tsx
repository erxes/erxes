import type { AssistantWorkGiven } from '@erxes/core-contract';
import { IconArrowUpRight } from '@tabler/icons-react';
import { RelativeDateDisplay } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { InboxActions } from '~/modules/assistant/works/InboxActions';
import { WorkOutcome, WorkQuestion, WorkStatus } from '~/modules/assistant/works/WorkParts';
import { HOME_NS } from '../i18n';
import type { Employee } from '../useEmployees';

export interface WorkProps {
  work: AssistantWorkGiven;
  employees: Employee[];
}

/** Who works on which record, and the way to it. */
export const WorkHead = ({ work, employees }: WorkProps) => {
  const { t } = useTranslation(HOME_NS);
  const { t: workT } = useTranslation('common', { keyPrefix: 'assistant-work' });
  const employee = employees.find((row) => row.id === work.agentId);

  return (
    <div className="flex min-w-0 items-start gap-3 @sm:items-center">
      <AgentBloub
        appearance={employee?.look ?? agentAppearance()}
        size="sm"
        dot={work.status === 'working' ? 'working' : null}
      />
      {/* In a narrow tile the state goes under the names, which then have the width to show the time. */}
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 @sm:flex-row @sm:items-center @sm:gap-3">
        <div className="flex w-full min-w-0 flex-col @sm:flex-1">
          <span className="truncate text-sm font-medium text-foreground">
            {work.recordName ?? work.agentName}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {work.agentName}
            <span aria-hidden> · </span>
            <RelativeDateDisplay value={work.updatedAt}>
              <RelativeDateDisplay.Value value={work.updatedAt} />
            </RelativeDateDisplay>
          </span>
        </div>
        {/* A question under it says by itself that it waits for an answer. */}
        {work.status !== 'needs_you' && <WorkStatus work={work} t={workT} />}
      </div>
      {work.link?.startsWith('/') && (
        <Link
          to={work.link}
          aria-label={t('work.open')}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-foreground/8 hover:text-foreground focus-visible:shadow-focus"
        >
          <IconArrowUpRight aria-hidden className="size-4" />
        </Link>
      )}
    </div>
  );
};

/** A work in the member's inbox: what it asks or how it ended, and what they may do with it. */
export const InboxRow = ({ work, employees }: WorkProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'assistant-work' });

  return (
    <li className="flex flex-col gap-3 p-4">
      <WorkHead work={work} employees={employees} />
      {work.status === 'needs_you' ? (
        <WorkQuestion work={work} t={t} />
      ) : (
        <WorkOutcome work={work} t={t} />
      )}
      <InboxActions work={work} />
    </li>
  );
};
