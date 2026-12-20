import type { ChatMessage, User } from '@erxes/core-contract';
import { memberQueries } from '@erxes/core-contract/client';
import { IconMoodPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { cn, IconTip, memberName } from 'erxes-ui';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import { EmojiPicker } from './EmojiPicker';

/** The active team by id, for names in mentions and reactions. */
export const useMemberMap = () => {
  const team = useQuery(memberQueries.team);

  return new Map((team.data?.data ?? []).map((member) => [member.id, member]));
};

const whoReacted = (ids: string[], members: Map<string, User>, me: string, you: string) =>
  ids
    .map((id) => {
      if (id === me) return you;

      const member = members.get(id);

      return member ? memberName(member) : '…';
    })
    .join(', ');

const ReactionChip = ({
  emoji,
  count,
  mine,
  label,
  ...props
}: Omit<ComponentProps<'button'>, 'children'> & {
  emoji: string;
  count: number;
  mine: boolean;
  label: string;
}) => (
  <button
    {...props}
    type="button"
    aria-pressed={mine}
    aria-label={label}
    className={cn(
      'inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs tabular-nums transition-colors',
      mine
        ? 'border-primary/60 bg-primary/10 text-primary-text'
        : 'border-border bg-background hover:border-foreground/20 hover:bg-accent',
    )}
  >
    <span className="text-sm leading-none">{emoji}</span>
    <span className="font-medium">{count}</span>
  </button>
);

/** A message's reactions: one chip per emoji, lit when the member is among them. */
export const Reactions = ({
  message,
  members,
  onReact,
}: {
  message: ChatMessage;
  members: Map<string, User>;
  onReact: (emoji: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const { user } = useSession();

  if (!message.reactions.length) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {message.reactions.map(({ emoji, userIds }) => {
        const mine = userIds.includes(user.id);

        const who = t('reacted-with', '{{people}} reacted with {{emoji}}', {
          people: whoReacted(userIds, members, user.id, t('you', 'You')),
          emoji,
        });

        return (
          <IconTip key={emoji} label={who}>
            <ReactionChip
              emoji={emoji}
              count={userIds.length}
              mine={mine}
              // The name starts with what the chip shows, then says who.
              label={`${emoji} ${userIds.length}: ${who}`}
              onClick={() => onReact(emoji)}
            />
          </IconTip>
        );
      })}
      <EmojiPicker
        onPick={onReact}
        label={t('add-reaction', 'Add reaction')}
        trigger={
          <button
            type="button"
            aria-label={t('add-reaction', 'Add reaction')}
            className="inline-flex h-6 items-center rounded-full border border-dashed px-2 text-muted-foreground hover:border-foreground/20 hover:bg-accent hover:text-foreground"
          >
            <IconMoodPlus className="size-3.5" />
          </button>
        }
      />
    </div>
  );
};
