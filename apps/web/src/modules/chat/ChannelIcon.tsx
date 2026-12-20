import type { ChatChannel } from '@erxes/core-contract';
import { IconHash, IconLock, IconSpeakerphone } from '@tabler/icons-react';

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
