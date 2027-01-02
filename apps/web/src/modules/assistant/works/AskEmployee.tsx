import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, DropdownMenu, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryFailed } from '~/components/QueryState';
import { useRoster } from '~/modules/settings/agents/useRoster';
import { AgentBloub } from '../AgentBloub';
import { WordsForm } from './WordsForm';

/** A line to give one of the AI employees something to do on this record. */
export const AskEmployee = ({ type, id }: { type: string; id: string }) => {
  const { t } = useTranslation('common', { keyPrefix: 'assistant-work' });
  const client = useQueryClient();
  const { toast } = useToast();
  const { query, employees } = useRoster();
  const [chosen, setChosen] = useState<string>();
  const employee = employees.find((each) => each.id === chosen) ?? employees[0];

  const give = useMutation(
    orpc.assistantWorks.give.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: orpc.assistantWorks.key() }),
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  if (!employee)
    return query.isError ? (
      <QueryFailed error={query.error} retry={query.refetch} className="flex-row px-0 py-2" />
    ) : null;

  return (
    <div className="flex items-center gap-1.5 py-2">
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('choose-employee', 'AI employee: {{name}}', { name: employee.name })}
            />
          }
        >
          <AgentBloub appearance={employee.look} size="sm" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start">
          <DropdownMenu.RadioGroup value={employee.id} onValueChange={setChosen}>
            {employees.map(({ id: agentId, name, look }) => (
              <DropdownMenu.RadioItem key={agentId} value={agentId}>
                <AgentBloub appearance={look} size="xs" />
                {name}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>
      <WordsForm
        label={t('ask-employee', 'Ask {{name}} to do something here', { name: employee.name })}
        send={t('redo', 'Send')}
        busy={give.isPending}
        onSend={(note) =>
          give.mutate({ recordType: type, recordId: id, agentId: employee.id, note })
        }
      />
    </div>
  );
};
