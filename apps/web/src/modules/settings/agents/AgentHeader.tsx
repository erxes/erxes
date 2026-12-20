import {
  IconBolt,
  IconChevronLeft,
  IconInfoCircle,
  IconMessageCircle,
  IconPlus,
  IconSettings,
  type TablerIcon,
} from '@tabler/icons-react';
import { Badge, Breadcrumb, Button, buttonVariants, cn, PageHeader, Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { EditableAgentBloub } from '~/modules/assistant/AgentBloub';
import { SidepanelToggle } from '~/modules/assistant/sidepanel/SidepanelToggle';
import { useEmployeeState } from '~/modules/assistant/works/useEmployeeState';
import { type AgentMode, employeeOf } from './agentModes';
import { EmployeeChatsSheet } from './EmployeeChatsSheet';
import type { SavedAgent } from './savedAgent';
import { ThreadParticipants } from './ThreadParticipants';
import { useNewEmployeeChat } from './useNewEmployeeChat';

const useModeLabels = (): Record<AgentMode, string> => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return {
    chat: t('mode-chat', 'Chat'),
    workflows: t('mode-workflows', 'Workflows'),
    settings: t('mode-settings', 'Settings'),
    about: t('mode-about', 'About'),
  };
};

const MODE_ICONS: Record<AgentMode, TablerIcon> = {
  chat: IconMessageCircle,
  workflows: IconBolt,
  settings: IconSettings,
  about: IconInfoCircle,
};

const ModeTabs = ({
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
    <Tabs value={mode} onValueChange={onMode}>
      <Tabs.List variant="flush" aria-label={t('modes', 'Parts of this page')} className="h-10">
        {modes.map((item) => {
          const Icon = MODE_ICONS[item];

          return (
            <Tabs.Trigger key={item} value={item}>
              <Icon aria-hidden />
              {labels[item]}
              {item === 'workflows' && routines > 0 && (
                <Badge variant="success" size="sm">
                  {routines}
                </Badge>
              )}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
    </Tabs>
  );
};

/** The chat's own buttons: who wrote in it, an AI employee's earlier chats, and a fresh one. */
const ChatActions = ({ saved, onNewTry }: { saved: SavedAgent; onNewTry: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const newChat = useNewEmployeeChat();
  const employee = employeeOf(saved);

  return (
    <div className="flex items-center gap-1">
      {employee && <ThreadParticipants agent={employee} />}
      {employee && <EmployeeChatsSheet agent={employee} />}
      <Button
        variant="ghost"
        size="sm"
        aria-label={t('new-chat', 'New chat')}
        onClick={employee ? newChat : onNewTry}
      >
        <IconPlus />
        <span className="hidden lg:inline">{t('new-chat', 'New chat')}</span>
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

  const modeTabs = saved && modes.length > 1 && (
    <ModeTabs modes={modes} mode={mode} routines={routines} onMode={onMode} />
  );

  return (
    <>
      {/* Nothing is cut at its edge, so the open tab's line lands on the rule under it. */}
      <PageHeader className="overflow-visible">
        <PageHeader.Start className="min-w-0 flex-initial">
          <Who saved={saved} manages={manages} dot={dot} />
        </PageHeader.Start>
        {saved && (
          <PageHeader.End className="shrink-0">
            {mode === 'chat' && <ChatActions saved={saved} onNewTry={onNewTry} />}
            {modeTabs && <div className="hidden sm:flex">{modeTabs}</div>}
            {mode === 'chat' && employeeOf(saved) && <SidepanelToggle />}
          </PageHeader.End>
        )}
      </PageHeader>
      {/* A phone's header has no room for the tabs: they get a bar of their own, which scrolls. */}
      {modeTabs && (
        <div className="border-b bg-background sm:hidden">
          <div className="-mb-px flex overflow-x-auto px-3 pb-px hide-scroll">{modeTabs}</div>
        </div>
      )}
    </>
  );
};
