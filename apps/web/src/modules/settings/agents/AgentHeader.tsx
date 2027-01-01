import {
  IconBolt,
  IconChevronLeft,
  IconFolder,
  IconInfoCircle,
  IconMessageCircle,
  IconPlus,
  IconSettings,
  type TablerIcon,
} from '@tabler/icons-react';
import { Badge, Breadcrumb, Button, buttonVariants, cn, PageHeader, Tabs } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { EditableAgentBloub } from '~/modules/assistant/AgentBloub';
import { useEmployeeState } from '~/modules/assistant/works/useEmployeeState';
import { useWriterIds } from '~/modules/chat/typing';
import { useStateCaption } from '~/modules/home/useEmployees';
import { type AgentMode, employeeOf } from './agentModes';
import type { SavedAgent } from './savedAgent';

const useModeLabels = (): Record<AgentMode, string> => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return {
    files: t('mode-files', 'Files'),
    chat: t('mode-chat', 'Chat'),
    try: t('mode-chat', 'Chat'),
    workflows: t('mode-workflows', 'Workflows'),
    settings: t('mode-settings', 'Settings'),
    about: t('mode-about', 'About'),
  };
};

const MODE_ICONS: Record<AgentMode, TablerIcon> = {
  chat: IconMessageCircle,
  try: IconMessageCircle,
  files: IconFolder,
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
              <Icon aria-hidden className="max-sm:hidden" />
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

/** Restart a customer agent's test session. */
const NewTry = ({ onNewTry }: { onNewTry: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <Button variant="ghost" size="sm" onClick={onNewTry}>
      <IconPlus />
      {t('new-chat', 'New chat')}
    </Button>
  );
};

const STATE_BADGES = { needs: 'warning', working: 'info' } as const;

/** What an AI employee does now, when it works or waits for the member. */
const StatePill = ({ userId }: { userId: string }) => {
  const state = useEmployeeState()(userId);
  const answering = useWriterIds().includes(userId);
  const dot = state.dot !== 'needs' && answering ? 'working' : state.dot;
  const caption = useStateCaption()({ dot, routines: state.routines });

  return (
    (dot === 'needs' || dot === 'working') && (
      <Badge variant={STATE_BADGES[dot]} size="sm" className="ml-2 shrink-0">
        {caption.text}
      </Badge>
    )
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
              {employeeOf(saved) ? (
                <Link
                  className="truncate text-sm font-medium hover:underline"
                  to={paths.aiTeam.tab(saved.id, 'about')}
                >
                  {saved.name}
                </Link>
              ) : (
                <Breadcrumb.Page variant="text">{saved.name}</Breadcrumb.Page>
              )}
              {saved.userId && <StatePill userId={saved.userId} />}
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
  children,
}: {
  /** Undefined while the agent loads. */
  saved: SavedAgent | undefined;
  manages: boolean;
  modes: AgentMode[];
  mode: AgentMode;
  onMode: (mode: AgentMode) => void;
  onNewTry: () => void;
  children?: ReactNode;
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
            {children}
            {mode === 'try' && <NewTry onNewTry={onNewTry} />}
            {modeTabs && <div className="hidden lg:flex">{modeTabs}</div>}
          </PageHeader.End>
        )}
      </PageHeader>
      {/* A phone's header has no room for the tabs: they get a bar of their own, which scrolls. */}
      {modeTabs && (
        <div className="border-b bg-background lg:hidden">
          <div className="-mb-px flex overflow-x-auto px-1 pb-px hide-scroll sm:px-3">
            {modeTabs}
          </div>
        </div>
      )}
    </>
  );
};
