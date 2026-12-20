import { IconMenu2, IconPin, IconPinFilled } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentTile, PluginBadge } from '../AgentParts';
import type { AssistantTab } from '../assistantState';
import { FilesSheet } from '../files/FilesSheet';
import { ThreadActions, useThreadActions } from '../ThreadActions';
import { useTabTitle, useThread } from '../useThread';
import { RenameInput } from './RenameInput';

/** The files of the AI employee the chat is with, or of the assistant. */
const ChatFiles = ({ chat }: { chat: AssistantTab }) => {
  const { t } = useTranslation('assistant');
  const actsAs = useThread(chat.threadId).data?.actsAs;
  const { agent } = useTabTitle(chat);

  return (
    <FilesSheet
      actsAs={actsAs ?? undefined}
      agentName={(actsAs && agent?.name) || t('title', 'Assistant')}
    />
  );
};

/** The open chat's title, renamed in place, its pin and its menu; on a phone, the way to the chats. */
export const ChatHeader = ({
  chat,
  onShowChats,
  onDeleted,
}: {
  chat: AssistantTab;
  onShowChats: (() => void) | null;
  onDeleted: (threadId: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const actions = useThreadActions(onDeleted);
  const { title, agent } = useTabTitle(chat);
  const thread = useThread(chat.threadId).data;
  const [editing, setEditing] = useState(false);
  const pinLabel = thread?.pinned ? t('unpin', 'Unpin') : t('pin', 'Pin');

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 px-3">
      {onShowChats && (
        <IconTip label={t('show-chats', 'Show chats')}>
          <Button
            variant="ghost"
            size="icon"
            tone="muted"
            aria-label={t('show-chats', 'Show chats')}
            onClick={onShowChats}
          >
            <IconMenu2 />
          </Button>
        </IconTip>
      )}
      {agent && <AgentTile agent={agent} size="sm" />}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {thread && editing ? (
          <div className="w-full max-w-md">
            <RenameInput
              thread={thread}
              onDone={() => setEditing(false)}
              onSave={(next) => actions.rename(thread, next)}
            />
          </div>
        ) : thread ? (
          <IconTip label={t('rename', 'Rename')}>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="min-w-0 truncate rounded-md px-1.5 py-1 text-left text-sm font-semibold outline-none hover:bg-accent focus-visible:shadow-focus"
            >
              {title}
            </button>
          </IconTip>
        ) : (
          <span className="truncate px-1.5 text-sm font-semibold text-muted-foreground">
            {title}
          </span>
        )}
        {agent && <PluginBadge agent={agent} />}
        {thread && !editing && (
          <IconTip label={pinLabel}>
            <Button
              variant="ghost"
              size="icon"
              tone="muted"
              aria-label={pinLabel}
              aria-pressed={thread.pinned}
              onClick={() => actions.togglePin(thread)}
            >
              {thread.pinned ? <IconPinFilled /> : <IconPin />}
            </Button>
          </IconTip>
        )}
      </div>
      <ChatFiles chat={chat} />
      <ThreadActions
        threadId={chat.threadId}
        onRename={() => setEditing(true)}
        onDeleted={onDeleted}
      />
    </header>
  );
};
