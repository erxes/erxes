import { IconSparkles } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { HOME_NS } from './i18n';
import { DashboardToolbar } from './dashboard/components/DashboardToolbar';
import { DashboardProvider, useDashboard } from './dashboard/context/DashboardProvider';
import { HomeGreeting } from './components/HomeGreeting';
import { HomeDashboard } from './dashboard/components/HomeDashboard';
import { DashboardWidgetCatalog } from './dashboard/components/DashboardWidgetCatalog';

interface DashboardProps {
  back?: () => void;
  onCustomize: () => void;
}

const HomeLayout = ({ back, onCustomize }: DashboardProps) => {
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
              <DashboardToolbar onCustomize={onCustomize} />
            </div>
          </div>
          <HomeDashboard />
        </div>
      </div>
      {isEditing && <DashboardWidgetCatalog />}
    </div>
  );
};

export const DashboardPage = (props: DashboardProps) => (
  <DashboardProvider>
    <HomeLayout {...props} />
  </DashboardProvider>
);
