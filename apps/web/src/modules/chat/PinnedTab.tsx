import type { ChatChannel } from '@erxes/core-contract';
import { IconPin } from '@tabler/icons-react';
import { PanelEmpty } from './PanelEmpty';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { MessageItem } from './MessageItem';
import { useMemberMap } from './Reactions';
import { usePinned } from './useChat';

/** The conversation's pinned messages, newest pin first. */
export const PinnedTab = ({
  channel,
  onOpenThread,
}: {
  channel: ChatChannel;
  onOpenThread: (id: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const members = useMemberMap();
  const pinned = usePinned(channel.id);

  return (
    <QueryState
      query={pinned}
      isEmpty={(page) => !page.data.length}
      empty={
        <PanelEmpty
          icon={<IconPin />}
          title={t('no-pins', 'Nothing pinned yet')}
          hint={t('no-pins-hint', 'Pin a message from its menu to keep it here for everyone.')}
        />
      }
    >
      {(page) => (
        <div className="flex flex-col py-2">
          {page.data.map((message) => (
            <MessageItem
              key={message.id}
              message={message}
              grouped={false}
              members={members}
              canManage={channel.canManage}
              onOpenThread={onOpenThread}
            />
          ))}
        </div>
      )}
    </QueryState>
  );
};
