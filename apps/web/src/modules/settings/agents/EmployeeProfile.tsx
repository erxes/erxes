import { Button, Collapsible } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { ChatBrowser } from '~/modules/assistant/page/ChatBrowser';
import { AgentAbout } from './AgentAbout';
import type { SavedAgent } from './savedAgent';

/** Earlier sessions open in the assistant. New conversations start in team chat. */
export const EmployeeProfile = ({ employee }: { employee: SavedAgent & { userId: string } }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <div className="flex flex-col gap-4">
      <AgentAbout saved={employee} />
      <Collapsible>
        <Collapsible.Trigger render={<Button variant="ghost" size="sm" tone="muted" />}>
          <Collapsible.TriggerIcon className="size-3" />
          {t('shared-sessions', 'Shared sessions')}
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
  );
};
