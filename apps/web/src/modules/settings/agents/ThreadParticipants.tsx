import type { AssistantThreadParticipant } from '@erxes/core-contract';
import { Button, Popover, useFormat } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { ParticipantFaces } from '~/modules/assistant/ParticipantFaces';
import { useThread } from '~/modules/assistant/useThread';
import { useSession } from '~/modules/auth/session';

/** How many faces the button shows; the rest are in the list it opens. */
const FACES = 4;

const PersonRow = ({ person }: { person: AssistantThreadParticipant }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'participants' });
  const { relative } = useFormat();
  const { user } = useSession();
  const { name, email, messageCount, lastMessageAt } = person;

  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <UserAvatar name={name} src={person.avatarUrl} className="size-7 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-foreground">
          {name}
          {person.id === user.id && (
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {t('you', 'You')}
            </span>
          )}
        </span>
        {email && email !== name && (
          <span className="truncate text-xs text-muted-foreground">{email}</span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground tabular-nums">
        {/* Who only started the chat, as a workflow's owner does, wrote nothing in it. */}
        <span>
          {messageCount > 0
            ? t('messages', '{{count}} messages', { count: messageCount })
            : t('started', 'Started the chat')}
        </span>
        <time dateTime={lastMessageAt}>{relative(lastMessageAt)}</time>
      </span>
    </li>
  );
};

/** Who wrote in the open chat with an AI employee: their faces, and a list on a click. */
export const ThreadParticipants = ({ agent }: { agent: TeamAgent }) => {
  const { t } = useTranslation('assistant');
  const [threadId] = useQueryState('thread');
  const thread = useThread(threadId).data;

  if (!thread?.participants.length || thread.actsAs !== agent.userId) return null;

  const people = thread.participants;
  const title = t('participants.title', 'Who chatted');
  const count = t('participants.count', '{{count}} people', { count: people.length });

  return (
    <Popover>
      <Popover.Trigger render={<Button variant="ghost" size="sm" />}>
        <ParticipantFaces people={people} max={FACES} className="size-5" />
        <span className="sr-only">{`${title}: ${count}`}</span>
        <span aria-hidden className="hidden md:inline">
          {count}
        </span>
      </Popover.Trigger>
      <Popover.Content align="end" aria-label={title} className="w-80 max-w-(--available-width)">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        <ul className="mt-1 flex max-h-80 flex-col overflow-y-auto">
          <li className="flex items-center gap-2.5 py-1.5">
            <AgentBloub appearance={agentAppearance(agent)} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-foreground">{agent.name}</span>
              <span className="text-xs text-muted-foreground">
                {t('employee.role', 'AI employee')}
              </span>
            </span>
          </li>
          {people.map((person) => (
            <PersonRow key={person.id} person={person} />
          ))}
        </ul>
      </Popover.Content>
    </Popover>
  );
};
