import type { ChatChannel, User } from '@erxes/core-contract';
import { IconCheck, IconLock, IconX } from '@tabler/icons-react';
import { cn, IconTip, isAiMember, memberName } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { mentionMatches } from '~/modules/activity/useMentions';
import { useMemberMap } from './Reactions';
import { mayAddPeople, useMembers } from './useChat';

type Place = 'in' | 'out' | 'locked';

const IN_CHANNEL = 6;
const OUTSIDE = 4;

const byKind = (list: User[]) => [
  ...list.filter((member) => isAiMember(member)),
  ...list.filter((member) => !isAiMember(member)),
];

export const useChannelMentions = (channel: ChatChannel) => {
  const { t } = useTranslation('chat');
  const members = useMembers(channel.id);
  const [adding, setAdding] = useState<Record<string, boolean>>({});
  const isChannel = channel.kind === 'channel';
  const mayAdd = mayAddPeople(channel);

  const inside = new Set([
    ...channel.agents.map((agent) => agent.id),
    ...(members.data?.data ?? []).map((member) => member.userId),
  ]);

  const placeOf = (member: User): Place => {
    if (!isChannel || inside.has(member.id)) return 'in';

    return isAiMember(member) && !mayAdd ? 'locked' : 'out';
  };

  const suggest = (team: User[], query: string) => {
    const found = team.filter((member) => member.kind !== 'bot' && mentionMatches(member, query));
    const here = found.filter((member) => inside.has(member.id));

    const away = found.filter(
      (member) => !inside.has(member.id) && (isAiMember(member) || channel.visibility === 'public'),
    );

    return [...byKind(here).slice(0, IN_CHANNEL), ...byKind(away).slice(0, OUTSIDE)];
  };

  const onPick = (member: User) => {
    const place = placeOf(member);

    if (place === 'locked') return false;

    if (place === 'out' && isAiMember(member))
      setAdding((current) => ({ ...current, [member.id]: true }));

    return true;
  };

  return {
    placeOf,
    suggest: isChannel ? suggest : undefined,
    onPick,
    groupOf: isChannel
      ? (member: User) =>
          placeOf(member) === 'in'
            ? t('in-channel', 'In this channel')
            : t('not-in-channel', 'Not in this channel')
      : undefined,
    adding,
    toggle: (id: string) => setAdding((current) => ({ ...current, [id]: !current[id] })),
    dismiss: (id: string) =>
      setAdding((current) =>
        Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)),
      ),
    toAdd: (mentioned: string[]) => mentioned.filter((id) => adding[id]),
    reset: () => setAdding({}),
  };
};

export type ChannelMentions = ReturnType<typeof useChannelMentions>;

export const MentionOption = ({ member, place }: { member: User; place: Place }) => {
  const { t } = useTranslation('chat');

  return (
    <span className={cn('flex min-w-0 flex-1 items-center gap-2', place !== 'in' && 'opacity-60')}>
      <UserAvatar
        name={memberName(member)}
        src={member.avatarUrl}
        ai={isAiMember(member)}
        className="size-5"
      />
      <span className="min-w-0 flex-1 truncate">{memberName(member)}</span>
      {place === 'locked' ? (
        <IconTip label={t('add-agent-locked', 'Only its owners and admins add AI employees')}>
          <IconLock className="size-3.5 text-muted-foreground" />
        </IconTip>
      ) : (
        isAiMember(member) && <span className="text-2xs text-muted-foreground">AI</span>
      )}
    </span>
  );
};

export const AddAgentChips = ({
  channel,
  mentions,
  mentioned,
}: {
  channel: ChatChannel;
  mentions: ChannelMentions;
  mentioned: string[];
}) => {
  const { t } = useTranslation('chat');
  const team = useMemberMap();
  const shown = Object.keys(mentions.adding).filter((id) => mentioned.includes(id));

  if (!shown.length) return null;

  return (
    <div className="flex flex-wrap gap-1.5 px-2.5 pt-2.5">
      {shown.map((id) => {
        const on = Boolean(mentions.adding[id]);
        const member = team.get(id);
        const name = member ? memberName(member) : t('someone', 'Someone');

        return (
          <span
            key={id}
            className={cn(
              'flex h-7 items-center gap-1 rounded-full border pr-1 pl-2.5 text-xs',
              on ? 'border-primary/40 bg-primary/5 text-foreground' : 'text-muted-foreground',
            )}
          >
            <button
              type="button"
              aria-pressed={on}
              className="flex items-center gap-1"
              onClick={() => mentions.toggle(id)}
            >
              {on && <IconCheck className="size-3.5 text-primary-text" />}
              {t('add-to-channel', '{{name}} · Add to #{{channel}}', {
                name,
                channel: channel.name ?? '',
              })}
            </button>
            <button
              type="button"
              aria-label={t('remove-person', 'Remove {{name}}', { name })}
              className="rounded-full p-0.5 hover:bg-accent"
              onClick={() => mentions.dismiss(id)}
            >
              <IconX className="size-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
};
