import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { Button, Dialog } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { PeoplePicker } from './PeoplePicker';
import { useChatAction } from './useChat';

/** A group conversation holds up to eight others besides the member. */
const MAX_PEOPLE = 8;

/** Opens a direct conversation with one person or AI employee, or a group with several. */
export const NewMessageDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('chat');
  const navigate = useNavigate();
  const { refresh } = useChatAction();
  const [people, setPeople] = useState<string[]>([]);

  const start = useMutation(
    orpc.chat.openDirect.mutationOptions({
      onSuccess: (channel) => {
        void refresh();
        setPeople([]);
        onOpenChange(false);
        void navigate(paths.chat.channel(channel.id));
      },
    }),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="sm:max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('new-message', 'New message')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'new-message-hint',
              'Pick one person for a direct conversation, or up to eight for a group.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <PeoplePicker value={people} onValueChange={setPeople} max={MAX_PEOPLE} />
        {start.isError && (
          <p role="alert" className="text-sm text-destructive-text">
            {messageOf(start.error)}
          </p>
        )}
        <Dialog.Footer>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button
            disabled={!people.length || start.isPending}
            onClick={() => start.mutate({ userIds: people })}
          >
            {people.length > 1 ? t('start-group', 'Start group') : t('start', 'Start conversation')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};
