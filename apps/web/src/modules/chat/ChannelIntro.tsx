import type { ChatChannel } from '@erxes/core-contract';
import { IconHash, IconLock, IconSpeakerphone } from '@tabler/icons-react';
import { useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { channelTitle } from './useChat';

/** The mark of a channel: private, announcement, or a plain #. */
export const ChannelIcon = ({
  channel,
  className,
}: {
  channel: Pick<ChatChannel, 'visibility' | 'posting'>;
  className?: string;
}) => {
  if (channel.visibility === 'private') return <IconLock className={className} />;

  if (channel.posting === 'admins') return <IconSpeakerphone className={className} />;

  return <IconHash className={className} />;
};

/** What the top of a conversation says before its first message. */
export const ChannelIntro = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const format = useFormat();
  const agent = channel.kind === 'direct' && channel.people[0]?.kind === 'agent';

  if (channel.kind !== 'channel')
    return (
      <div className="flex flex-col gap-3 px-5 pt-10 pb-6">
        <div className="flex -space-x-2">
          {channel.people.slice(0, 4).map((person) => (
            <UserAvatar
              key={person.id}
              name={person.name ?? person.email ?? ''}
              src={person.avatarUrl}
              ai={person.kind === 'agent'}
              ring="lg"
              className="size-14"
            />
          ))}
        </div>
        <h2 className="text-xl font-semibold text-foreground">{channelTitle(channel)}</h2>
        <p className="max-w-xl text-sm text-muted-foreground">
          {agent
            ? t(
                'intro-agent',
                'This is your private line to {{name}}, an AI employee. Ask it anything about your work in erxes: it answers right here, using what you are allowed to see.',
                { name: channelTitle(channel) },
              )
            : t('intro-direct', 'This is the start of your conversation with {{name}}.', {
                name: channelTitle(channel),
              })}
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
