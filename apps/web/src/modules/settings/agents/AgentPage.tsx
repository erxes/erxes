import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { PageContainer, ScrollArea, Spinner } from 'erxes-ui';
import { parseAsString, useQueryStates } from 'nuqs';
import { type ReactNode, Suspense, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { CHAT_LINKS } from '~/modules/assistant/page/usePageChat';
import { SidepanelProvider } from '~/modules/assistant/sidepanel/sidepanelContext';
import { useCan } from '~/modules/auth/session';
import { AgentHeader } from './AgentHeader';
import { type AgentMode, employeeOf, MODE_TABS, modeAt, modesOf } from './agentModes';
import type { SavedAgent } from './savedAgent';

// Each part loads when it opens, so the page starts with its header alone.
const EmployeeDirect = lazyNamed(async () => {
  const [page] = await Promise.all([
    import('./EmployeeDirect'),
    import('~/modules/chat/EmployeeMessages'),
    i18n.loadNamespaces(['chat', 'assistant']),
  ]);

  return page;
}, 'EmployeeDirect');

const EmployeeProfile = lazyNamed(() => import('./EmployeeProfile'), 'EmployeeProfile');

const EmployeeFiles = lazyNamed(() => import('./EmployeeFiles'), 'EmployeeFiles');

const TryAgent = lazyNamed(() => import('./TryAgent'), 'TryAgent');

const EmployeeWorkflows = lazyNamed(() => import('./EmployeeWorkflows'), 'EmployeeWorkflows');

const AgentSettingsTabs = lazyNamed(() => import('./AgentSettingsTabs'), 'AgentSettingsTabs');

const AgentAbout = lazyNamed(() => import('./AgentAbout'), 'AgentAbout');

/** Shared width and spacing for the profile, workflows and settings. */
const Scrolled = ({ children }: { children: ReactNode }) => (
  <ScrollArea className="min-h-0 flex-1" fitWidth>
    <div className="mx-auto max-w-3xl p-4 sm:p-6">{children}</div>
  </ScrollArea>
);

interface ModeProps {
  saved: SavedAgent;
  mode: AgentMode;
  tab: string | null;
  tryKey: number;
  onTab: (tab: string) => void;
}

/** The selected tab of the agent's page. Keyed by agent: a draft never moves to another one. */
const AgentModeView = ({ saved, mode, tab, tryKey, onTab }: ModeProps) => {
  const employee = employeeOf(saved);

  if (mode === 'try') return <TryAgent key={tryKey} agent={saved} />;

  if (mode === 'files' && employee)
    return (
      <SidepanelProvider>
        <EmployeeFiles employee={employee} />
      </SidepanelProvider>
    );

  return (
    <Scrolled>
      {mode === 'workflows' && employee && <EmployeeWorkflows agent={employee} />}
      {mode === 'settings' && (
        <AgentSettingsTabs saved={saved} tab={tab ?? 'setup'} onTab={onTab} />
      )}
      {mode === 'about' &&
        (employee ? <EmployeeProfile employee={employee} /> : <AgentAbout saved={saved} />)}
    </Scrolled>
  );
};

/** Team employees open in a direct message. Existing sessions live in the assistant. */
export const AgentPage = () => {
  const { id = '' } = useParams();
  const agent = useQuery(orpc.agents.get.queryOptions({ input: { id } }));
  const can = useCan();
  const manages = can('assistant.manage');
  const [{ thread, sub }] = useQueryStates(CHAT_LINKS);

  const [{ tab }, setPage] = useQueryStates({
    tab: parseAsString,
    reply: parseAsString,
    details: parseAsString,
    artifact: parseAsString,
  });

  const setTab = (next: string | null) =>
    void setPage({ tab: next, reply: null, details: null, artifact: null });

  const employee = agent.data && employeeOf(agent.data);
  const [tryKey, setTryKey] = useState(0);

  const modes = agent.data
    ? modesOf(agent.data, { manages, seesWorkflows: can('automations.view') })
    : [];

  const mode = modeAt(tab, modes);

  if (thread)
    return (
      <Navigate
        replace
        to={sub !== null ? paths.assistantSubagent(thread, sub) : paths.assistantThread(thread)}
      />
    );

  const header = (tools?: ReactNode) => (
    <AgentHeader
      saved={agent.data}
      manages={manages}
      modes={modes}
      mode={mode}
      onMode={(next) => setTab(next === 'settings' && employee ? 'about' : MODE_TABS[next])}
      onNewTry={() => setTryKey((was) => was + 1)}
    >
      {tools}
    </AgentHeader>
  );

  const direct = mode === 'chat' && employee;

  return (
    <PageContainer>
      {(!direct || !agent.isSuccess) && header()}
      <QueryState query={agent} gone={paths.home} className="py-12">
        {(saved) => (
          <Suspense fallback={direct ? header() : <Spinner className="mx-auto my-12" />}>
            {direct ? (
              <EmployeeDirect key={direct.userId} employee={direct} renderHeader={header} />
            ) : (
              <AgentModeView
                key={saved.id}
                saved={saved}
                mode={mode}
                tab={tab}
                tryKey={tryKey}
                onTab={setTab}
              />
            )}
          </Suspense>
        )}
      </QueryState>
    </PageContainer>
  );
};
