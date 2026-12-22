import { Button, Collapsible, ScrollArea } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { KeyNotice } from '~/modules/assistant/EmptyState';
import { ChatBrowser } from '~/modules/assistant/page/ChatBrowser';
import { CanvasLayout } from '~/modules/assistant/page/CanvasLayout';
import type { SavedAgent } from './savedAgent';

/** Earlier sessions open in the assistant. New conversations start in team chat. */
export const EmployeeProfile = ({
  employee,
  children,
}: {
  employee: SavedAgent & { userId: string };
  children: ReactNode;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <CanvasLayout threadId={null} actsAs={employee.userId} agentName={employee.name}>
      <ScrollArea className="min-h-0 flex-1" fitWidth>
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
          {children}
          {!employee.runsOn && <KeyNotice />}
          <Collapsible>
            <Collapsible.Trigger render={<Button variant="ghost" size="sm" tone="muted" />}>
              <Collapsible.TriggerIcon className="size-3" />
              {t('past-sessions', 'Past sessions')}
            </Collapsible.Trigger>
            <Collapsible.Panel>
              <div className="flex flex-col gap-3 p-3">
                <ChatBrowser
                  filter={{ actsAs: employee.userId }}
                  pathOf={paths.assistantThread}
                  currentId={null}
                  showTime
                  onDeleted={() => undefined}
                  onOpen={() => undefined}
                />
              </div>
            </Collapsible.Panel>
          </Collapsible>
        </div>
      </ScrollArea>
    </CanvasLayout>
  );
};
