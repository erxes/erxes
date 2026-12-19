import { Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { Suspense, useState } from 'react';
import { lazyNamed } from '~/lib/lazyNamed';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { useAskAssistant } from '~/modules/assistant/useAskAssistant';
import { AgentHome } from './AgentHome';

const DashboardPage = lazyNamed(() => import('./DashboardPage'), 'DashboardPage');

export const HomePage = () => {
  const ask = useAskAssistant();
  const panel = useAtomValue(assistantOpenState);
  const [widgets, setWidgets] = useState(false);
  const showDashboard = !ask || panel || widgets;
  const dashboard = () => setWidgets(true);

  return (
    <>
      {ask && <AgentHome visible={!showDashboard} send={ask} dashboard={dashboard} />}
      {showDashboard && (
        <Suspense fallback={<Spinner />}>
          <DashboardPage
            back={ask && !panel ? () => setWidgets(false) : undefined}
            onCustomize={dashboard}
          />
        </Suspense>
      )}
    </>
  );
};
