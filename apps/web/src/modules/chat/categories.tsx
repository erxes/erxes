import type { ChatCategory, ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconDots,
  IconFolderPlus,
  IconFolderX,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, cn, Dialog, DropdownMenu, Input, Label, Sidebar, useConfirm } from 'erxes-ui';
import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatAction } from './useChat';

/** What the name dialog is for: a new category (filing a conversation under it), or a rename. */
export type Naming = { category: ChatCategory } | { fileChannelId: string | null } | null;

/** Names a new category or renames one; a new one can take the conversation it was made from. */
export const CategoryNameDialog = ({
  naming,
  onClose,
}: {
  naming: Naming;
  onClose: () => void;
}) => {
  const { t } = useTranslation('chat');
  const id = useId();
  const { refresh, failed } = useChatAction();
  const current = naming && 'category' in naming ? naming.category : null;
  const [name, setName] = useState(current?.name ?? '');

  const fileUnder = useMutation(orpc.chat.updateMembership.mutationOptions({ onError: failed }));

  const done = () => {
    void refresh();
    onClose();
  };

  const create = useMutation(
    orpc.chatCategories.create.mutationOptions({
      onSuccess: async (category) => {
        const channelId = naming && 'fileChannelId' in naming ? naming.fileChannelId : null;

        if (channelId) await fileUnder.mutateAsync({ id: channelId, categoryId: category.id });

        done();
      },
    }),
  );

  const rename = useMutation(orpc.chatCategories.update.mutationOptions({ onSuccess: done }));
  const error = create.error ?? rename.error;

  return (
    <Dialog open={naming !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            const trimmed = name.trim();

            if (!trimmed) return;

            if (current) rename.mutate({ id: current.id, name: trimmed });
            else create.mutate({ name: trimmed });
          }}
        >
          <Dialog.Header>
            <Dialog.Title>
              {current
                ? t('rename-category', 'Rename category')
                : t('new-category', 'New category')}
            </Dialog.Title>
            <Dialog.Description>
              {t('category-hint', 'Only you see your categories.')}
            </Dialog.Description>
          </Dialog.Header>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={id}>{t('category-name', 'Name')}</Label>
            <Input
              id={id}
              value={name}
              maxLength={60}
              placeholder={t('category-placeholder', 'Clients, Team leads…')}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive-text">
              {messageOf(error)}
            </p>
          )}
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending || rename.isPending}>
              {current ? t('save', 'Save') : t('create-category', 'Create category')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};

/** A conversation's menu in the list: which of the member's categories it's filed under. */
export const MoveToCategory = ({
  channel,
  categories,
  onNew,
}: {
  channel: ChatChannel;
  categories: ChatCategory[];
  onNew: () => void;
}) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const current = channel.membership?.categoryId ?? null;

  const file = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  if (!channel.membership) return null;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Sidebar.MenuAction
            showOnHover
            aria-label={t('conversation-menu', 'Conversation menu')}
          />
        }
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" className="min-w-52">
        <DropdownMenu.Label>{t('move-to', 'Move to category')}</DropdownMenu.Label>
        {categories.map((category) => (
          <DropdownMenu.Item
            key={category.id}
            onClick={() => file.mutate({ id: channel.id, categoryId: category.id })}
          >
            <IconCheck className={cn('size-4', category.id !== current && 'invisible')} />
            {category.name}
          </DropdownMenu.Item>
        ))}
        <DropdownMenu.Item onClick={onNew}>
          <IconFolderPlus className="size-4" />
          {t('new-category-dots', 'New category…')}
        </DropdownMenu.Item>
        {current && (
          <>
            <DropdownMenu.Separator />
            <DropdownMenu.Item onClick={() => file.mutate({ id: channel.id, categoryId: null })}>
              <IconFolderX className="size-4" />
              {t('remove-from-category', 'Take out of the category')}
            </DropdownMenu.Item>
          </>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** A category's own menu: rename, move up or down, remove. */
const CategoryMenu = ({
  category,
  categories,
  onRename,
}: {
  category: ChatCategory;
  categories: ChatCategory[];
  onRename: () => void;
}) => {
  const { t } = useTranslation('chat');
  const { confirm } = useConfirm();
  const { refresh, failed } = useChatAction();
  const options = { onSuccess: refresh, onError: failed };
  const reorder = useMutation(orpc.chatCategories.reorder.mutationOptions(options));
  const remove = useMutation(orpc.chatCategories.remove.mutationOptions(options));
  const index = categories.findIndex((item) => item.id === category.id);

  const move = (by: number) => {
    const ids = categories.map((item) => item.id);
    const [moved] = ids.splice(index, 1);

    if (!moved) return;

    ids.splice(index + by, 0, moved);
    reorder.mutate({ ids });
  };

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={<Sidebar.GroupAction aria-label={t('category-menu', '{{name}} menu', category)} />}
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Item onClick={onRename}>
          <IconPencil className="size-4" />
          {t('rename', 'Rename')}
        </DropdownMenu.Item>
        {index > 0 && (
          <DropdownMenu.Item onClick={() => move(-1)}>
            <IconArrowUp className="size-4" />
            {t('move-up', 'Move up')}
          </DropdownMenu.Item>
        )}
        {index < categories.length - 1 && (
          <DropdownMenu.Item onClick={() => move(1)}>
            <IconArrowDown className="size-4" />
            {t('move-down', 'Move down')}
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          variant="destructive"
          onClick={() =>
            void confirm({
              message: t(
                'remove-category-confirm',
                'Remove {{name}}? Its conversations go back to Channels and Direct messages.',
                category,
              ),
            }).then(() => remove.mutate({ id: category.id }))
          }
        >
          <IconTrash className="size-4" />
          {t('remove-category', 'Remove category')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** One of the member's categories in the list: a folding header, its menu and its conversations. */
export const CategorySection = ({
  category,
  categories,
  empty,
  onRename,
  children,
}: {
  category: ChatCategory;
  categories: ChatCategory[];
  empty: boolean;
  onRename: () => void;
  children: ReactNode;
}) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();

  const fold = useMutation(
    orpc.chatCategories.update.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  return (
    <Sidebar.Group>
      <Sidebar.GroupLabel>
        <button
          type="button"
          aria-expanded={!category.collapsed}
          className="flex min-w-0 flex-1 items-center gap-1 text-left"
          onClick={() => fold.mutate({ id: category.id, collapsed: !category.collapsed })}
        >
          <IconChevronDown
            className={cn(
              'size-3 shrink-0 transition-transform',
              category.collapsed && '-rotate-90',
            )}
          />
          <span className="truncate">{category.name}</span>
        </button>
      </Sidebar.GroupLabel>
      <CategoryMenu category={category} categories={categories} onRename={onRename} />
      {!category.collapsed && (
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {children}
            {empty && (
              <li className="px-2 py-1 text-xs text-muted-foreground">
                {t('category-empty', 'Move conversations here from their menu')}
              </li>
            )}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      )}
    </Sidebar.Group>
  );
};

/** At the end of the list: a new category of the member's own. */
export const NewCategoryButton = ({ onNew }: { onNew: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <div className="px-2 pt-1">
      <Button variant="ghost" size="sm" className="w-full justify-start" onClick={onNew}>
        <IconFolderPlus />
        <span className="text-muted-foreground">{t('new-category', 'New category')}</span>
      </Button>
    </div>
  );
};
