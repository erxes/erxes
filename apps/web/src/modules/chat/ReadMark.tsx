import type { ChatChannel, ChatMessage } from '@erxes/core-contract';
import { IconCheck, IconChecks } from '@tabler/icons-react';
import { IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import { useReaders } from './useChat';

/** Who has read a message of the member's own; null on others' and in channels. */
export const useReadBy = (channel: ChatChannel) => {
  const { user } = useSession();
  const people = useReaders(channel).data?.data;

  return (message: ChatMessage) => {
    if (!people || message.userId !== user.id || message.kind === 'system' || message.deletedAt)
      return null;

    return people
      .filter(
        ({ userId, lastReadAt }) =>
          userId !== user.id && lastReadAt && lastReadAt >= message.createdAt,
      )
      .map(({ person }) => person.name ?? person.email ?? '');
  };
};

/** On the member's own message in a direct chat or a group: sent, or read and by whom. */
export const ReadMark = ({ readBy }: { readBy: string[] }) => {
  const { t } = useTranslation('chat');

  const label = readBy.length
    ? t('read-by', 'Read by {{names}}', { names: readBy.join(', ') })
    : t('sent', 'Sent');

  return (
    <IconTip label={label}>
      <span className="absolute right-1.5 bottom-1 size-3.5">
        <span className="sr-only">{label}</span>
        {readBy.length ? (
          <IconChecks className="size-3.5 text-primary-text" />
        ) : (
          <IconCheck className="size-3.5 text-muted-foreground" />
        )}
      </span>
    </IconTip>
  );
};
