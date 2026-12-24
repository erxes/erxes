import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Input, Label } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatNav } from './chatState';
import { PeoplePicker } from './PeoplePicker';
import { useChatAction } from './useChat';

/** A group without a name holds up to eight others besides the member; one with a name, 249. */
const MAX_PEOPLE = { nameless: 8, named: 249 };

/** Opens a direct conversation with one person or AI employee, or a group with several. */
export const NewMessageDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('chat');
  const { openChannel } = useChatNav();
  const { refresh } = useChatAction();
  const [people, setPeople] = useState<string[]>([]);
  const [name, setName] = useState('');
  const nameId = useId();
  const group = people.length > 1;

  const start = useMutation({
    mutationFn: () =>
      group && name.trim()
        ? orpc.chat.createGroup.call({ name: name.trim(), userIds: people })
        : orpc.chat.openDirect.call({ userIds: people }),
    onSuccess: (channel) => {
      void refresh();
      onOpenChange(false);
      openChannel(channel.id);
    },
  });

  const needsName = people.length > MAX_PEOPLE.nameless && !name.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="sm:max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('new-message', 'New message')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'new-message-hint',
              'Pick one person for a direct conversation, or several for a group chat.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <PeoplePicker value={people} onValueChange={setPeople} max={MAX_PEOPLE.named} />
        {group && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={nameId}>
              {t('group-name', 'Group name')}{' '}
              {people.length <= MAX_PEOPLE.nameless && (
                <span className="font-normal text-muted-foreground">
                  {t('optional', '(optional)')}
                </span>
              )}
            </Label>
            <Input
              id={nameId}
              value={name}
              maxLength={80}
              placeholder={t('group-name-placeholder', 'Friday lunch, Site B team…')}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        )}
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
            disabled={!people.length || needsName || start.isPending}
            onClick={() => start.mutate()}
          >
            {group ? t('start-group', 'Start group') : t('start', 'Start conversation')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};
