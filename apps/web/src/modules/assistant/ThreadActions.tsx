import type { AssistantThread } from '@erxes/core-contract';
import {
  IconBrain,
  IconDots,
  IconDownload,
  IconPencil,
  IconPin,
  IconPinnedOff,
  IconSettings,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  DropdownMenu,
  IconTip,
  Input,
  Label,
  useConfirm,
  useToast,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { saveFile } from '~/lib/files';
import { useAssistantSettingsPath, useMemoryPath } from './settingsPath';
import { threadMarkdown } from './exportMarkdown';
import { useMayDelete } from './sharedChat';
import { transcriptOf } from './transcriptRows';
import {
  conversationOptions,
  loadWholeHistory,
  shownView,
  threadTitle,
  useThread,
} from './useThread';

/** Rename, pin, export and delete a conversation, with an error toast for each that fails. */
export const useThreadActions = (onDeleted: (threadId: string) => void) => {
  const { t } = useTranslation('assistant');
  const client = useQueryClient();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const onError = (error: Error) => toast({ variant: 'destructive', title: messageOf(error) });

  const refresh = (id: string) =>
    Promise.all([
      client.invalidateQueries({ queryKey: orpc.assistant.threads.key() }),
      client.invalidateQueries({ queryKey: orpc.assistant.thread.key({ input: { id } }) }),
    ]);

  const update = useMutation(
    orpc.assistant.updateThread.mutationOptions({
      onSuccess: (_result, { id }) => refresh(id),
      onError,
    }),
  );

  const remove = useMutation(
    orpc.assistant.removeThread.mutationOptions({
      onSuccess: (_result, { id }) => {
        onDeleted(id);
        void refresh(id);
      },
      onError,
    }),
  );

  return {
    rename: (thread: AssistantThread, title: string, onDone?: () => void) =>
      update.mutate({ id: thread.id, title }, { onSuccess: onDone }),
    togglePin: (thread: AssistantThread) =>
      update.mutate({ id: thread.id, pinned: !thread.pinned }),
    exportMarkdown: (thread: AssistantThread) =>
      void client
        .query({ ...conversationOptions(thread.id), staleTime: 'static' })
        .then(() => loadWholeHistory(client, thread.id))
        .then((data) => {
          const title = threadTitle(thread, t);
          const { messages } = transcriptOf(shownView(data));
          const text = threadMarkdown(title, messages, window.location.origin);

          return saveFile(new Blob([text], { type: 'text/markdown' }), `${title}.md`);
        })
        .catch(onError),
    remove: (thread: AssistantThread) =>
      void confirm({
        message: t('delete-confirm', 'Delete this conversation? This cannot be undone.'),
        options: { okLabel: t('delete', 'Delete'), variants: { ok: 'destructive' } },
      }).then(() => remove.mutate({ id: thread.id })),
  };
};

export type ThreadActionsApi = ReturnType<typeof useThreadActions>;

export type ThreadMenuParts = Pick<typeof DropdownMenu, 'Item' | 'Separator'>;

/** A conversation's menu items, for a dropdown or a right-click menu; `children` go above Delete. */
export const ThreadMenuItems = ({
  menu: Menu,
  thread,
  actions,
  onRename,
  children,
}: {
  menu: ThreadMenuParts;
  thread: AssistantThread;
  actions: ThreadActionsApi;
  onRename: () => void;
  children?: React.ReactNode;
}) => {
  const { t } = useTranslation('assistant');
  const mayDelete = useMayDelete();

  return (
    <>
      <Menu.Item onClick={onRename}>
        <IconPencil />
        {t('rename', 'Rename')}
      </Menu.Item>
      <Menu.Item onClick={() => actions.togglePin(thread)}>
        {thread.pinned ? <IconPinnedOff /> : <IconPin />}
        {thread.pinned ? t('unpin', 'Unpin') : t('pin', 'Pin')}
      </Menu.Item>
      <Menu.Item onClick={() => actions.exportMarkdown(thread)}>
        <IconDownload />
        {t('export', 'Export as Markdown')}
      </Menu.Item>
      {children}
      {mayDelete(thread) && (
        <>
          <Menu.Separator />
          <Menu.Item variant="destructive" onClick={() => actions.remove(thread)}>
            <IconTrash />
            {t('delete', 'Delete')}
          </Menu.Item>
        </>
      )}
    </>
  );
};

const RenameDialog = ({
  thread,
  open,
  onOpenChange,
  onSave,
}: {
  thread: AssistantThread;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (title: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const [title, setTitle] = useState(thread.title ?? '');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="sm:max-w-md">
        <Dialog.HeaderCombined
          title={t('rename-title', 'Rename conversation')}
          description={t('rename-description', 'The new title shows in its tab and in history.')}
        />
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (title.trim()) onSave(title.trim());
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="assistant-thread-title">{t('title-label', 'Title')}</Label>
            <Input
              id="assistant-thread-title"
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={!title.trim()}>
            {t('save', 'Save')}
          </Button>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};

const SettingsItem = () => {
  const { t } = useTranslation('assistant');
  const navigate = useNavigate();
  const settingsPath = useAssistantSettingsPath();

  return (
    <DropdownMenu.Item onClick={() => void navigate(settingsPath)}>
      <IconSettings />
      {t('open-settings', 'Assistant settings')}
    </DropdownMenu.Item>
  );
};

const MemoryItem = ({ actsAs }: { actsAs: string | null }) => {
  const { t } = useTranslation('assistant');
  const navigate = useNavigate();
  const to = useMemoryPath(actsAs);

  return (
    <DropdownMenu.Item onClick={() => void navigate(to)}>
      <IconBrain />
      {t('memory-and-skills', 'Memory & skills')}
    </DropdownMenu.Item>
  );
};

/**
 * The open conversation's menu. `onRename` renames in place where the title is shown; without
 * it a dialog asks. `onCloseTab` adds Close tab, for the side panel's tabs.
 */
export const ThreadActions = ({
  threadId,
  onCloseTab,
  onRename,
  onDeleted,
}: {
  threadId: string | null;
  onCloseTab?: () => void;
  onRename?: () => void;
  onDeleted: (threadId: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const thread = useThread(threadId).data;
  const [renaming, setRenaming] = useState(false);
  const actions = useThreadActions(onDeleted);

  return (
    <>
      <DropdownMenu>
        <IconTip label={t('actions', 'Conversation actions')}>
          <DropdownMenu.Trigger
            aria-label={t('actions', 'Conversation actions')}
            render={<Button variant="ghost" size="icon" tone="muted" />}
          >
            <IconDots className="size-4" />
          </DropdownMenu.Trigger>
        </IconTip>
        <DropdownMenu.Content align="end" className="min-w-48">
          {thread ? (
            <ThreadMenuItems
              menu={DropdownMenu}
              thread={thread}
              actions={actions}
              onRename={onRename ?? (() => setRenaming(true))}
            >
              {onCloseTab && (
                <DropdownMenu.Item onClick={onCloseTab}>
                  <IconX />
                  {t('close-tab-short', 'Close tab')}
                </DropdownMenu.Item>
              )}
              <MemoryItem actsAs={thread.actsAs} />
              <SettingsItem />
            </ThreadMenuItems>
          ) : (
            <>
              <MemoryItem actsAs={null} />
              <SettingsItem />
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu>
      {thread && renaming && (
        <RenameDialog
          thread={thread}
          open={renaming}
          onOpenChange={setRenaming}
          onSave={(next) => actions.rename(thread, next, () => setRenaming(false))}
        />
      )}
    </>
  );
};
