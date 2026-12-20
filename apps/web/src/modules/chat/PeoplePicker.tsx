import type { User } from '@erxes/core-contract';
import { memberQueries } from '@erxes/core-contract/client';
import { IconCheck, IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Badge, cn, Command, isAiMember, memberName } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { useSession } from '~/modules/auth/session';

const Picked = ({ people, onRemove }: { people: User[]; onRemove: (id: string) => void }) => {
  const { t } = useTranslation('chat');

  if (!people.length) return null;

  return (
    <div className="flex flex-wrap gap-1.5 border-b p-2">
      {people.map((person) => (
        <span
          key={person.id}
          className="flex h-7 items-center gap-1.5 rounded-full bg-accent py-0.5 pr-1 pl-0.5 text-xs font-medium text-foreground"
        >
          <UserAvatar
            name={memberName(person)}
            src={person.avatarUrl}
            ai={isAiMember(person)}
            corners="circle"
            className="size-6"
          />
          {memberName(person)}
          <button
            type="button"
            aria-label={t('remove-person', 'Remove {{name}}', { name: memberName(person) })}
            className="rounded-full p-0.5 hover:bg-background"
            onClick={() => onRemove(person.id)}
          >
            <IconX className="size-3" />
          </button>
        </span>
      ))}
    </div>
  );
};

/**
 * Picks teammates and AI employees from the active team: a search box, the picked ones as chips
 * and the rest as a list. `exclude` leaves out people already there.
 */
export const PeoplePicker = ({
  value,
  onValueChange,
  exclude = [],
  max,
}: {
  value: string[];
  onValueChange: (ids: string[]) => void;
  exclude?: string[];
  max?: number;
}) => {
  const { t } = useTranslation('chat');
  const { user } = useSession();
  const team = useQuery(memberQueries.team);

  const everyone = (team.data?.data ?? []).filter(
    (person) => person.id !== user.id && !exclude.includes(person.id) && person.kind !== 'bot',
  );

  const picked = everyone.filter((person) => value.includes(person.id));
  const full = max !== undefined && value.length >= max;

  const toggle = (id: string) =>
    onValueChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);

  // Nobody to pick: a note, not an empty list.
  if (team.isSuccess && !everyone.length)
    return (
      <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
        {t(
          'no-teammates',
          'Nobody else is on the team yet. Invite teammates in Settings › Team and roles.',
        )}
      </p>
    );

  return (
    <div className="overflow-hidden rounded-lg border">
      <Command>
        <Picked people={picked} onRemove={toggle} />
        <Command.Input placeholder={t('find-people', 'Find teammates and AI employees')} />
        <Command.List className="max-h-64">
          <Command.Empty>
            {team.isPending ? t('loading', 'Loading…') : t('no-people', 'Nobody matches')}
          </Command.Empty>
          {everyone.map((person) => {
            const on = value.includes(person.id);

            return (
              <Command.Item
                key={person.id}
                value={`${memberName(person)} ${person.email ?? ''} ${person.id}`}
                disabled={!on && full}
                onSelect={() => toggle(person.id)}
              >
                <UserAvatar
                  name={memberName(person)}
                  src={person.avatarUrl}
                  ai={isAiMember(person)}
                  className="size-6"
                />
                <span className="min-w-0 flex-1 truncate">{memberName(person)}</span>
                {isAiMember(person) && (
                  <Badge variant="secondary" size="sm">
                    {t('ai-employee', 'AI employee')}
                  </Badge>
                )}
                <IconCheck className={cn('size-4 text-primary-text', !on && 'invisible')} />
              </Command.Item>
            );
          })}
        </Command.List>
      </Command>
    </div>
  );
};
