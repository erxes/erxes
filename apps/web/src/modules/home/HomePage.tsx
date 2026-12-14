import { IconSparkles } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { useAskAssistant } from '~/modules/assistant/useAskAssistant';
import { AgentHome } from './AgentHome';
import { HOME_NS } from './i18n';
import { DashboardToolbar } from './dashboard/components/DashboardToolbar';
import { DashboardWidgetCatalog } from './dashboard/components/DashboardWidgetCatalog';
import { HomeDashboard } from './dashboard/components/HomeDashboard';
import { DashboardProvider, useDashboard } from './dashboard/context/DashboardProvider';
import { HomeGreeting } from './components/HomeGreeting';

const HomeLayout = ({ back }: { back?: () => void }) => {
  const { isEditing } = useDashboard();
  const { t } = useTranslation(HOME_NS);

  return (
    <div className="flex h-full bg-muted/30">
      <div className="styled-scroll h-full min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <HomeGreeting />
            <div className="flex flex-wrap items-center gap-2">
              {back && !isEditing && (
                <Button variant="outline" onClick={back}>
                  <IconSparkles />
                  {t('assistant')}
                </Button>
              )}
              <DashboardToolbar />
            </div>
          </div>
          <HomeDashboard />
        </div>
      </div>
      {isEditing && <DashboardWidgetCatalog />}
    </div>
  );
};

const HomeContent = () => {
  const ask = useAskAssistant();
  const panel = useAtomValue(assistantOpenState);
  const { isEditing } = useDashboard();
  const [widgets, setWidgets] = useState(false);
  const showDashboard = !ask || panel || widgets || isEditing;

  return (
    <>
      {ask && <AgentHome visible={!showDashboard} send={ask} dashboard={() => setWidgets(true)} />}
      {showDashboard && <HomeLayout back={ask && !panel ? () => setWidgets(false) : undefined} />}
    </>
  );
};

export const HomePage = () => (
  <DashboardProvider>
    <HomeContent />
  </DashboardProvider>
);
