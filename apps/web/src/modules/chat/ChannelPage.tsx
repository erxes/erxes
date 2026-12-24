import type { ComponentProps } from 'react';
import { ChannelView } from './ChannelView';
import { ChatNavContext } from './chatState';
import { useChannelPageNav } from './useChannelPageNav';

/** A channel on a page of its own, beside Home's rail: `/channels/:channelId`. */
export const ChannelPage = ({
  directId,
  renderHeader,
}: Pick<ComponentProps<typeof ChannelView>, 'renderHeader'> & { directId?: string }) => {
  const nav = useChannelPageNav(directId);

  if (!nav.channelId) return null;

  return (
    <ChatNavContext value={nav}>
      {/* The conversation lays itself out by this box's width, as it does in the chat panel. */}
      <div className="@container/record-panel flex min-h-0 min-w-0 flex-1 flex-col">
        <ChannelView
          key={nav.channelId}
          channelId={nav.channelId}
          onClose={null}
          renderHeader={renderHeader}
        />
      </div>
    </ChatNavContext>
  );
};
