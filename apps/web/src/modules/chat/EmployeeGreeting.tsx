import type { ChatChannel, ChatPerson } from '@erxes/core-contract';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { firstNameOf } from '~/lib/useGreeting';
import { useSession } from '~/modules/auth/session';
import { PersonAvatar } from './PersonAvatar';
import { channelTitle } from './useChat';
import { WriterRow } from './WriterRow';

const FIRST_JOBS = [
  ['customers', 'List the customers added this week and who owns them'],
  ['unowned', 'Find customers without an owner'],
  ['team', 'Sum up what the team did yesterday'],
] as const;

/** An AI employee speaks first in its chat: it asks what to do, with usual jobs to pick from. */
export const EmployeeGreeting = ({
  channel,
  employee,
  onPick,
}: {
  channel: ChatChannel;
  employee: ChatPerson;
  /** Gives it a job; left out once the chat has begun. */
  onPick?: (job: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const { user } = useSession();
  const name = channelTitle(channel);

  return (
    <div className="px-5 pt-2.5 pb-0.5 action-enter">
      <WriterRow
        face={<PersonAvatar person={employee} face="md" className="size-9" />}
        name={name}
        kind={employee.kind}
      >
        <p className="text-sm break-words text-foreground">
          {t('greeting', 'Hi {{member}}, I’m {{name}}. What should I do first?', {
            member: firstNameOf(user),
            name,
          })}
        </p>
        {onPick && (
          <div className="flex flex-wrap gap-1.5 pt-1.5">
            {FIRST_JOBS.map(([key, text]) => {
              const job = t(`first-jobs.${key}`, text);

              return (
                <Button
                  key={key}
                  variant="outline"
                  size="multiline"
                  className="max-w-full text-left"
                  onClick={() => onPick(job)}
                >
                  {job}
                </Button>
              );
            })}
          </div>
        )}
      </WriterRow>
    </div>
  );
};
