import type { ChatChannel } from '@erxes/core-contract';
import { IconPlus } from '@tabler/icons-react';
import { Button, useFormat } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ChannelIcon } from './ChannelIcon';
import { askToMention, chatAddingState, useChatNav } from './chatState';
import { PersonAvatar } from './PersonAvatar';
import { channelTitle, mayAddPeople } from './useChat';

const ChannelAgents = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const nav = useChatNav();
  const setAdding = useSetAtom(chatAddingState);
  const canAdd = mayAddPeople(channel);

  if (!channel.agents.length && !canAdd) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {channel.agents.map((agent) => (
        <Button
          key={agent.id}
          variant="outline"
          size="sm"
          onClick={() => askToMention({ channelId: channel.id, userId: agent.id })}
        >
          <PersonAvatar person={agent} face="xs" className="size-5" />
          {agent.name ?? agent.email}
        </Button>
      ))}
      {canAdd && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setAdding('agent');
            nav.showDetails('members');
          }}
        >
          <IconPlus />
          {t('add-agent', 'Add AI employee')}
        </Button>
      )}
    </div>
  );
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
            <PersonAvatar key={person.id} person={person} face="lg" ring="lg" className="size-14" />
          ))}
        </div>
        <h2 className="text-xl font-semibold text-foreground">{channelTitle(channel)}</h2>
        <p className="max-w-xl text-sm text-muted-foreground">
          {agent
            ? t('intro-agent', 'Ask {{name}} anything about your work.', {
                name: channelTitle(channel),
              })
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
      <ChannelAgents channel={channel} />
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
