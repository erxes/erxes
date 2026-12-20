import { IconPlugConnected, IconPlus, IconSun } from '@tabler/icons-react';
import { AppLayoutFooterLink, cn, Sidebar } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { isPlainClick } from '~/lib/isPlainClick';
import { paths } from '~/lib/paths';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { useCan } from '~/modules/auth/session';
import { useNavApps } from '~/modules/navigation/apps';
import { useAppTabs } from '~/modules/navigation/useAppTabs';
import { useMayOpenIntegrations } from '~/modules/settings/integrations/catalog';
import { useGivenWorks } from '~/modules/assistant/works/useGivenWorks';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';
import { HOME_NS } from '../i18n';
import { needsMember } from '../needsMember';
import { useEmployees, useStateCaption } from '../useEmployees';

/** A row of two lines: who it is, and under it whose it is or what it does now. */
const Person = ({ name, caption, tone }: { name: string; caption: string; tone?: string }) => (
  <span className="flex min-w-0 flex-1 flex-col">
    <span className="truncate">{name}</span>
    <span className={cn('truncate text-xs font-normal', tone ?? 'text-muted-foreground')}>
      {caption}
    </span>
  </span>
);

const Yours = () => {
  const { t } = useTranslation(HOME_NS);
  const { pathname } = useLocation();

  return (
    <Sidebar.Group variant="flush">
      <Sidebar.GroupLabel>{t('rail.yours')}</Sidebar.GroupLabel>
      <Sidebar.GroupContent>
        <Sidebar.Menu>
          <Sidebar.MenuItem>
            <Sidebar.MenuButton
              className="h-11"
              isActive={pathname === paths.assistant}
              render={<Link to={paths.assistant} />}
            >
              {/* In a span: the row sizes a bare icon down to its own 16px. */}
              <span className="flex size-7 shrink-0 items-center justify-center">
                <AssistantAvatar size={24} state="idle" />
              </span>
              <Person name={t('rail.assistant')} caption={t('rail.private')} />
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        </Sidebar.Menu>
      </Sidebar.GroupContent>
    </Sidebar.Group>
  );
};

const AiTeam = () => {
  const { t } = useTranslation(HOME_NS);
  const { pathname } = useLocation();
  const manages = useCan()('assistant.manage');
  const { employees } = useEmployees();
  const agents = useAgents().data ?? [];
  const captionOf = useStateCaption();

  return (
    <Sidebar.Group variant="flush">
      <Sidebar.GroupLabel>
        <span className="flex-1">{t('rail.ai-team')}</span>
        <span className="font-normal tracking-normal normal-case">{t('rail.shared')}</span>
      </Sidebar.GroupLabel>
      <Sidebar.GroupContent>
        <Sidebar.Menu>
          {employees.map((employee) => {
            const caption = captionOf(employee);

            return (
              <Sidebar.MenuItem key={employee.id}>
                <Sidebar.MenuButton
                  className="h-11"
                  isActive={pathname === employee.to}
                  render={<Link to={employee.to} />}
                >
                  <AgentBloub appearance={employee.look} size="sm" dot={employee.dot} />
                  <Person name={employee.name} caption={caption.text} tone={caption.tone} />
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>
            );
          })}
          {/* The customer agents made before: they answer customers, so they take no team work. */}
          {agents
            .filter((agent) => !agent.inTeam)
            .map((agent) => (
              <Sidebar.MenuItem key={agent.id}>
                <Sidebar.MenuButton
                  className="h-11"
                  isActive={pathname === paths.aiTeam.of(agent.id)}
                  render={<Link to={paths.aiTeam.of(agent.id)} />}
                >
                  <AgentBloub appearance={agentAppearance(agent)} size="sm" />
                  <Person name={agent.name} caption={t('rail.customer')} />
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>
            ))}
          {manages && (
            <Sidebar.MenuItem>
              <Sidebar.MenuButton
                isActive={pathname === paths.aiTeam.new}
                render={<Link to={paths.aiTeam.new} />}
              >
                <IconPlus />
                <span>{t('rail.hire')}</span>
              </Sidebar.MenuButton>
            </Sidebar.MenuItem>
          )}
          {!manages && employees.length === 0 && (
            <li className="px-2 py-1 text-xs text-muted-foreground">{t('rail.no-ai')}</li>
          )}
        </Sidebar.Menu>
      </Sidebar.GroupContent>
    </Sidebar.Group>
  );
};

const Workspace = () => {
  const { t } = useTranslation(HOME_NS);
  const apps = useNavApps();
  const { open } = useAppTabs(apps);

  return (
    <Sidebar.Group variant="flush">
      <Sidebar.GroupLabel>{t('rail.workspace')}</Sidebar.GroupLabel>
      <Sidebar.GroupContent>
        <Sidebar.Menu>
          {apps.map((app) => (
            <Sidebar.MenuItem key={app.id}>
              <Sidebar.MenuButton
                render={
                  <Link
                    to={paths.app(app.path)}
                    // A plain click resumes where the user left the app, as its top bar tab does.
                    onClick={(event) => {
                      if (isPlainClick(event)) {
                        event.preventDefault();
                        open(app);
                      }
                    }}
                  />
                }
              >
                <app.icon />
                <span>{app.label}</span>
              </Sidebar.MenuButton>
            </Sidebar.MenuItem>
          ))}
        </Sidebar.Menu>
      </Sidebar.GroupContent>
    </Sidebar.Group>
  );
};

/**
 * Home's sidebar, in the order a member needs it: today, their own assistant, the AI employees
 * the team shares, then the apps.
 */
export const HomeRail = () => {
  const { t } = useTranslation(HOME_NS);
  const { pathname } = useLocation();
  const chats = useCan()('assistant.chat');
  const works = useGivenWorks().data ?? [];
  const waiting = works.filter(needsMember).length;

  return (
    <>
      <Sidebar.Group variant="flush">
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            <Sidebar.MenuItem>
              <Sidebar.MenuButton
                isActive={pathname === paths.home}
                render={<Link to={paths.home} />}
              >
                <IconSun />
                <span>{t('rail.today')}</span>
              </Sidebar.MenuButton>
              {waiting > 0 && <Sidebar.MenuBadge>{waiting}</Sidebar.MenuBadge>}
            </Sidebar.MenuItem>
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
      {chats && <Yours />}
      <AiTeam />
      <Workspace />
    </>
  );
};

/**
 * Pinned at the rail's foot: what the organisation is connected to. Undefined for a member who
 * cannot open it, so the rail draws no empty foot.
 */
export const useHomeRailFooter = () => {
  const { t } = useTranslation(HOME_NS);

  return useMayOpenIntegrations() ? (
    <AppLayoutFooterLink
      to={paths.settings.integrations}
      name={t('rail.integrations')}
      icon={IconPlugConnected}
    />
  ) : undefined;
};
