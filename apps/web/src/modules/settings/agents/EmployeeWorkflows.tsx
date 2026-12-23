import type { Automation } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Empty } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { useCan, useSession } from '~/modules/auth/session';
import { aiStepOf, useAiWorkflows } from '~/modules/automations/aiWorkflows';
import { catalogQuery } from '~/modules/automations/automationQueries';
import { describeTrigger } from '~/modules/automations/builder/flowText';
import { QuickStarts } from './QuickStarts';
import { WorkflowCard } from './WorkflowCard';
import { WorkflowSheet } from './WorkflowSheet';

/** The sheet keeps its workflow while it closes. */
interface SheetState {
  open: boolean;
  workflow: Automation | null;
}

/** What an AI employee does by itself: its workflows, or with none yet, three to start at once. */
export const EmployeeWorkflows = ({ agent }: { agent: TeamAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents.workflows' });
  const manages = useCan()('automations.manage');
  const { timezone } = useSession().organization;
  const workflows = useAiWorkflows();
  const catalog = useQuery(catalogQuery());
  const events = catalog.data?.triggers ?? [];
  const [sheet, setSheet] = useState<SheetState>({ open: false, workflow: null });

  const create = manages && (
    <Button variant="outline" onClick={() => setSheet({ open: true, workflow: null })}>
      <IconPlus />
      {t('new', 'New workflow')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      {catalog.error && <p className="text-sm text-destructive-text">{messageOf(catalog.error)}</p>}
      <QueryState query={workflows} className="py-12">
        {(all) => {
          const own = all.filter((workflow) => aiStepOf(workflow)?.agentId === agent.userId);

          if (own.length === 0)
            return manages ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-medium text-muted-foreground">
                    {t('start-heading', 'Start with a routine')}
                  </h2>
                  {create}
                </div>
                <QuickStarts agent={agent} />
              </>
            ) : (
              <Empty>
                <Empty.Title>{t('empty', 'No workflows yet')}</Empty.Title>
              </Empty>
            );

          return (
            <>
              {create && <div className="flex justify-end">{create}</div>}
              <ul className="flex flex-col gap-3">
                {own.map((workflow) => (
                  <WorkflowCard
                    key={workflow.id}
                    workflow={workflow}
                    when={describeTrigger(workflow.definition.trigger, events, [], timezone)}
                    timezone={timezone}
                    onEdit={manages ? () => setSheet({ open: true, workflow }) : undefined}
                  />
                ))}
              </ul>
            </>
          );
        }}
      </QueryState>
      <WorkflowSheet
        agent={agent}
        events={events}
        open={sheet.open}
        workflow={sheet.workflow}
        onOpenChange={(open) => setSheet((was) => ({ ...was, open }))}
      />
    </div>
  );
};
