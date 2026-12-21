import { memberQueries } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { Checkbox, isAiMember, Label, memberName, Switch } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';

/**
 * Which AI employees answer in chat, when mentioned or in their direct conversation: all of
 * them (`null`), or the ones ticked.
 */
export const ChatAgentsSetting = ({
  agentIds,
  disabled,
  onChange,
}: {
  agentIds: string[] | null;
  disabled: boolean;
  onChange: (agentIds: string[] | null) => void;
}) => {
  const { t } = useTranslation('chat');
  const id = useId();
  const team = useQuery(memberQueries.team);
  const agents = (team.data?.data ?? []).filter((member) => member.kind === 'agent');
  const everyone = agentIds === null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-background p-5">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-base font-semibold">
            <label htmlFor={id}>{t('ai-employees-answer', 'Every AI employee answers')}</label>
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'ai-employees-answer-hint',
              'When mentioned in a channel they are in, and in their direct conversations. Turn off to pick which ones.',
            )}
          </p>
        </div>
        <Switch
          id={id}
          checked={everyone}
          disabled={disabled}
          onCheckedChange={(on) => onChange(on ? null : agents.map((agent) => agent.id))}
        />
      </div>
      {!everyone && (
        <ul className="flex flex-col gap-2 border-t pt-3">
          {agents.map((agent) => {
            const checkId = `${id}-${agent.id}`;
            const on = agentIds.includes(agent.id);

            return (
              <li key={agent.id} className="flex items-center gap-3 text-sm text-foreground">
                <Checkbox
                  id={checkId}
                  checked={on}
                  disabled={disabled}
                  onCheckedChange={(checked) =>
                    onChange(
                      checked
                        ? [...agentIds, agent.id]
                        : agentIds.filter((item) => item !== agent.id),
                    )
                  }
                />
                <UserAvatar
                  name={memberName(agent)}
                  src={agent.avatarUrl}
                  ai={isAiMember(agent)}
                  className="size-6"
                />
                <Label htmlFor={checkId} variant="peer">
                  {memberName(agent)}
                </Label>
              </li>
            );
          })}
          {!agents.length && (
            <li className="text-sm text-muted-foreground">
              {t('no-ai-employees', 'No AI employees yet. Add them in Settings › AI employees.')}
            </li>
          )}
        </ul>
      )}
    </section>
  );
};
