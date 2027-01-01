import { IconArrowLeft, IconBrain, IconHistory, IconPlus, IconSettings } from '@tabler/icons-react';
import { Button, buttonVariants, cn, IconTip, Popover } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { PERSONAL } from '../HistoryDialog';
import { IconAction } from '../IconAction';
import { useAssistantSettingsPath } from '../settingsPath';
import { ChatBrowser } from './ChatBrowser';

const SettingsLink = ({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: typeof IconSettings;
}) => (
  <Link
    to={to}
    className={cn(buttonVariants({ variant: 'ghost', tone: 'muted' }), 'w-full justify-start')}
  >
    <Icon />
    {label}
  </Link>
);

/** The member's chats with the assistant under one button: search, the list and its settings. */
const ChatsPopover = ({
  currentId,
  onDeleted,
}: {
  currentId: string | null;
  onDeleted: (threadId: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const settingsPath = useAssistantSettingsPath();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <IconTip label={t('history', 'Conversations')}>
        <Popover.Trigger
          aria-label={t('history', 'Conversations')}
          render={<Button variant="ghost" size="icon" tone="muted" />}
        >
          <IconHistory />
        </Popover.Trigger>
      </IconTip>
      <Popover.Content
        align="start"
        aria-label={t('history', 'Conversations')}
        className="flex max-h-(--available-height) w-80 flex-col"
      >
        <nav
          aria-label={t('history', 'Conversations')}
          className="flex h-112 min-h-0 flex-col gap-2 p-1"
        >
          <ChatBrowser
            filter={PERSONAL}
            pathOf={paths.assistantThread}
            currentId={currentId}
            focusSearch
            onDeleted={onDeleted}
            onOpen={() => setOpen(false)}
          />
          <div className="border-t pt-1">
            <SettingsLink
              to={paths.settings.assistantMemory}
              label={t('memory-and-skills', 'Memory & skills')}
              icon={IconBrain}
            />
            <SettingsLink
              to={settingsPath}
              label={t('open-settings', 'Assistant settings')}
              icon={IconSettings}
            />
          </div>
        </nav>
      </Popover.Content>
    </Popover>
  );
};

/** The start of the assistant page's header: back where the member came from, their chats, a new one. */
export const ChatsMenu = ({
  currentId,
  onBack,
  onNewChat,
  onDeleted,
}: {
  currentId: string | null;
  /** Null when the page was opened on its own, with nowhere to go back to. */
  onBack: (() => void) | null;
  onNewChat: () => void;
  onDeleted: (threadId: string) => void;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {onBack && (
        <IconAction label={t('back', 'Back')} onClick={onBack}>
          <IconArrowLeft />
        </IconAction>
      )}
      <ChatsPopover currentId={currentId} onDeleted={onDeleted} />
      <IconAction label={t('new-chat', 'New chat')} onClick={onNewChat}>
        <IconPlus />
      </IconAction>
    </div>
  );
};
