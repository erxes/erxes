import { IconChevronLeft, IconPlus } from '@tabler/icons-react';
import { Badge, Breadcrumb, Button, buttonVariants, cn, PageHeader, ToggleGroup } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { EditableAgentBloub } from '~/modules/assistant/AgentBloub';
import { useEmployeeState } from '~/modules/assistant/works/useEmployeeState';
import { type AgentMode, employeeOf } from './agentModes';
import { EmployeeChatsSheet } from './EmployeeChatsSheet';
import type { SavedAgent } from './savedAgent';
import { useNewEmployeeChat } from './useNewEmployeeChat';

const useModeLabels = (): Record<AgentMode, string> => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return {
    chat: t('mode-chat', 'Chat'),
    files: t('mode-files', 'Files'),
    workflows: t('mode-workflows', 'Workflows'),
    settings: t('mode-settings', 'Settings'),
    about: t('mode-about', 'About'),
  };
};

const ModeSwitch = ({
  modes,
  mode,
  routines,
  onMode,
}: {
  modes: AgentMode[];
  mode: AgentMode;
  routines: number;
  onMode: (mode: AgentMode) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const labels = useModeLabels();

  return (
    <ToggleGroup
      variant="outline"
      aria-label={t('modes', 'Parts of this page')}
      value={[mode]}
      onValueChange={([next]) => {
        if (next) onMode(next);
      }}
    >
      {modes.map((item) => (
        <ToggleGroup.Item key={item} value={item}>
          {labels[item]}
          {item === 'workflows' && routines > 0 && (
            <Badge variant="success" size="sm">
              {routines}
            </Badge>
          )}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup>
  );
};

/** The chat's own buttons: an AI employee's earlier chats, and a fresh one. */
const ChatActions = ({ saved, onNewTry }: { saved: SavedAgent; onNewTry: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const newChat = useNewEmployeeChat();
  const employee = employeeOf(saved);

  return (
    <div className="flex items-center gap-1">
      {employee && <EmployeeChatsSheet agent={employee} />}
      <Button
        variant="ghost"
        size="sm"
        aria-label={t('new-chat', 'New chat')}
        onClick={employee ? newChat : onNewTry}
      >
        <IconPlus />
        <span className="hidden sm:inline">{t('new-chat', 'New chat')}</span>
      </Button>
    </div>
  );
};

/** Who the page is about, with the way back to today: its face says what it does now. */
const Who = ({
  saved,
  manages,
  dot,
}: {
  saved: SavedAgent | undefined;
  manages: boolean;
  dot: ReturnType<ReturnType<typeof useEmployeeState>>['dot'];
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const today = t('today', 'Today');

  return (
    <Breadcrumb className="min-w-0">
      <Breadcrumb.List className="flex-nowrap">
        <Breadcrumb.Item>
          <Link
            to={paths.home}
            aria-label={today}
            className={cn(buttonVariants({ variant: 'ghost' }), 'text-muted-foreground')}
          >
            <IconChevronLeft className="sm:hidden" />
            <span className="hidden sm:inline">{today}</span>
          </Link>
        </Breadcrumb.Item>
        <Breadcrumb.Separator className="hidden sm:block" />
        {saved && (
          <Breadcrumb.Item className="min-w-0">
            <span className="flex min-w-0 items-center sm:ml-2">
              <EditableAgentBloub agent={saved} canManage={manages} size="sm" dot={dot} />
              <Breadcrumb.Page variant="text">{saved.name}</Breadcrumb.Page>
            </span>
          </Breadcrumb.Item>
        )}
      </Breadcrumb.List>
    </Breadcrumb>
  );
};

export const AgentHeader = ({
  saved,
  manages,
  modes,
  mode,
  onMode,
  onNewTry,
}: {
  /** Undefined while the agent loads. */
  saved: SavedAgent | undefined;
  manages: boolean;
  modes: AgentMode[];
  mode: AgentMode;
  onMode: (mode: AgentMode) => void;
  onNewTry: () => void;
}) => {
  const { dot, routines } = useEmployeeState()(saved?.userId ?? '');

  const modeSwitch = saved && modes.length > 1 && (
    <ModeSwitch modes={modes} mode={mode} routines={routines} onMode={onMode} />
  );

  return (
    <>
      <PageHeader>
        <PageHeader.Start className="min-w-0 flex-initial">
          <Who saved={saved} manages={manages} dot={dot} />
        </PageHeader.Start>
        {saved && (
          <PageHeader.End>
            {mode === 'chat' && <ChatActions saved={saved} onNewTry={onNewTry} />}
            {modeSwitch && <div className="hidden sm:flex">{modeSwitch}</div>}
          </PageHeader.End>
        )}
      </PageHeader>
      {/* A phone's header has no room for the modes: they get a bar of their own. */}
      {modeSwitch && (
        <div className="flex items-center border-b bg-background px-3 py-1.5 sm:hidden">
          {modeSwitch}
        </div>
      )}
    </>
  );
};
