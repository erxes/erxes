import type { ChatChannel } from '@erxes/core-contract';
import { IconLock } from '@tabler/icons-react';
import { useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useChatEmployee } from '~/modules/assistant/sharedChat';
import { ChannelIcon } from './ChannelIcon';
import { PersonAvatar } from './PersonAvatar';
import { channelTitle } from './useChat';

/** The same brief introduces the DM from either entry point. */
const EmployeeIntro = ({ userId, name }: { userId: string; name: string }) => {
  const { t } = useTranslation('chat');
  const employee = useChatEmployee(userId);

  if (employee?.instructions) return <span className="line-clamp-4">{employee.instructions}</span>;

  return t(
    'intro-agent',
    'This is your private line to {{name}}, an AI employee. Ask it anything about your work in erxes: it answers right here, using what you are allowed to see.',
    { name },
  );
};

/** What the top of a conversation says before its first message. */
export const ChannelIntro = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const format = useFormat();
  const agent = channel.kind === 'direct' ? channel.people[0] : undefined;

  if (channel.kind !== 'channel')
    return (
      <div className="flex flex-col gap-3 px-5 pt-10 pb-6">
        <div className="flex -space-x-2">
          {channel.people.slice(0, 4).map((person) => (
            <PersonAvatar key={person.id} person={person} face="lg" ring="lg" className="size-14" />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold break-words text-foreground">
            {channelTitle(channel)}
          </h2>
          {channel.kind === 'direct' && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <IconLock aria-hidden className="size-3.5" />
              {t('direct-private', 'Private message')}
            </span>
          )}
        </div>
        <p className="max-w-xl text-sm whitespace-pre-wrap break-words text-muted-foreground">
          {agent?.kind === 'agent' ? (
            <EmployeeIntro userId={agent.id} name={channelTitle(channel)} />
          ) : (
            t('intro-direct', 'This is the start of your conversation with {{name}}.', {
              name: channelTitle(channel),
            })
          )}
        </p>
      </div>
    );

  return (
    <div className="flex flex-col gap-3 px-5 pt-10 pb-6">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary-text">
        <ChannelIcon channel={channel} className="size-7" />
      </span>
      <h2 className="text-xl font-semibold text-foreground">
        {t('intro-title', 'Welcome to #{{name}}', { name: channel.name })}
      </h2>
      <p className="max-w-xl text-sm text-muted-foreground">
        {channel.description ||
          t('intro-channel', 'This is the very beginning of #{{name}}, made on {{date}}.', {
            name: channel.name,
            date: format.date(channel.createdAt),
          })}
      </p>
      {channel.posting === 'admins' && (
        <p className="w-fit rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
          {t(
            'intro-announcement',
            'An announcement channel: its admins post, everyone replies in threads.',
          )}
        </p>
      )}
    </div>
  );
};
