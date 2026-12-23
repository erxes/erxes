import { BrowseChannelsDialog } from './BrowseChannelsDialog';
import { ChatNavContext } from './chatState';
import { CreateChannelDialog } from './CreateChannelDialog';
import { useChannelPageNav } from './useChannelPageNav';

export type RailChannelDialog = 'create' | 'browse';

/** Home's rail makes and finds channels in chat's own dialogs, which here open a channel's page. */
export const RailChannelDialogs = ({
  shown,
  onShow,
}: {
  shown: RailChannelDialog;
  onShow: (dialog: RailChannelDialog | null) => void;
}) => {
  const close = (open: boolean) => {
    if (!open) onShow(null);
  };

  return (
    <ChatNavContext value={useChannelPageNav()}>
      {shown === 'create' ? (
        <CreateChannelDialog open onOpenChange={close} />
      ) : (
        <BrowseChannelsDialog open onOpenChange={close} onCreate={() => onShow('create')} />
      )}
    </ChatNavContext>
  );
};
