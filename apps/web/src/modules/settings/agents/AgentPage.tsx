import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { PageContainer, ScrollArea, Spinner } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { type ReactNode, Suspense, useState } from 'react';
import { useParams } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { SidepanelProvider } from '~/modules/assistant/sidepanel/sidepanelContext';
import { useCan } from '~/modules/auth/session';
import { AgentHeader } from './AgentHeader';
import { type AgentMode, employeeOf, FILES_LINK, MODE_TABS, modeAt, modesOf } from './agentModes';
import type { SavedAgent } from './savedAgent';

// Each part loads when it opens, so the page starts with its header alone.
const EmployeeChat = lazyNamed(() => import('./EmployeeChat'), 'EmployeeChat');

const TryAgent = lazyNamed(() => import('./TryAgent'), 'TryAgent');

const EmployeeWorkflows = lazyNamed(() => import('./EmployeeWorkflows'), 'EmployeeWorkflows');

const AgentSettingsTabs = lazyNamed(() => import('./AgentSettingsTabs'), 'AgentSettingsTabs');

const AgentAbout = lazyNamed(() => import('./AgentAbout'), 'AgentAbout');

/** A page that scrolls, for everything of an agent but its chat. */
const Scrolled = ({ children }: { children: ReactNode }) => (
  <ScrollArea className="min-h-0 flex-1" fitWidth>
    <div className="mx-auto max-w-3xl p-4 sm:p-6">{children}</div>
  </ScrollArea>
);

interface ModeProps {
  saved: SavedAgent;
  mode: AgentMode;
  manages: boolean;
  tab: string | null;
  tryKey: number;
  onTab: (tab: string) => void;
}

/** The open part of the page: a chat with it, its workflows or settings, or its job. */
const AgentModeView = ({ saved, mode, manages, tab, tryKey, onTab }: ModeProps) => {
  const employee = employeeOf(saved);

  if (mode === 'chat')
    return employee ? (
      <EmployeeChat key={saved.id} agent={employee} editableAvatar={manages} />
    ) : (
      <TryAgent key={`${saved.id}-${tryKey}`} agent={saved} />
    );

  return (
    <Scrolled>
      {mode === 'workflows' && employee && <EmployeeWorkflows key={saved.id} agent={employee} />}
      {mode === 'settings' && (
        <AgentSettingsTabs
          saved={saved}
          tab={tab && tab !== MODE_TABS.about ? tab : 'setup'}
          onTab={onTab}
        />
      )}
      {mode === 'about' && <AgentAbout saved={saved} />}
    </Scrolled>
  );
};

/**
 * Home › one agent, opened from the rail. It opens on a chat with the agent, drawn as the
 * assistant's, with its files in the panel beside it; its workflows and its settings (`?tab=`) are
 * one click away in the header.
 */
export const AgentPage = () => {
  const { id = '' } = useParams();
  const agent = useQuery(orpc.agents.get.queryOptions({ input: { id } }));
  const can = useCan();
  const manages = can('assistant.manage');
  const [tab, setTab] = useQueryState('tab');
  const [tryKey, setTryKey] = useState(0);

  const modes = agent.data
    ? modesOf(agent.data, { manages, seesWorkflows: can('automations.view') })
    : [];

  const mode = modeAt(tab, modes);

  return (
    <PageContainer>
      <SidepanelProvider key={id} opensOnFiles={tab === FILES_LINK}>
        <AgentHeader
          saved={agent.data}
          manages={manages}
          modes={modes}
          mode={mode}
          onMode={(next) => void setTab(MODE_TABS[next])}
          onNewTry={() => setTryKey((was) => was + 1)}
        />
        <QueryState query={agent} gone={paths.home} className="py-12">
          {(saved) => (
            <Suspense fallback={<Spinner className="mx-auto my-12" />}>
              <AgentModeView
                saved={saved}
                mode={mode}
                manages={manages}
                tab={tab}
                tryKey={tryKey}
                onTab={(next) => void setTab(next)}
              />
            </Suspense>
          )}
        </QueryState>
      </SidepanelProvider>
    </PageContainer>
  );
};
