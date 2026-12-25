import type { ChatChannel } from '@erxes/core-contract';
import { IconUsersGroup } from '@tabler/icons-react';
import { UserAvatar } from '~/components/UserAvatar';
import { fileDownloadUrl } from '~/lib/files';
import { ChannelIcon } from './ChannelIcon';
import { PersonAvatar } from './PersonAvatar';
import { channelTitle } from './useChat';

/** A conversation's large picture: its own, the other person's, or the mark of its kind. */
export const ConversationAvatar = ({ channel }: { channel: ChatChannel }) => {
  const person = channel.kind === 'direct' ? channel.people[0] : undefined;

  if (channel.photoFileId)
    return (
      <UserAvatar
        name={channelTitle(channel)}
        src={fileDownloadUrl(channel.photoFileId)}
        className="size-20"
      />
    );

  if (person) return <PersonAvatar person={person} face="lg" className="size-20" />;

  return (
    <span className="flex size-20 items-center justify-center rounded-2xl bg-primary/10 text-primary-text">
      {channel.kind === 'channel' ? (
        <ChannelIcon channel={channel} className="size-9" />
      ) : (
        <IconUsersGroup className="size-9" />
      )}
    </span>
  );
};
