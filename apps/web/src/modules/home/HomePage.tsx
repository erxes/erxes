import { HomeAiWork } from './components/HomeAiWork';
import { HomeAsk } from './components/HomeAsk';
import { HomeGreeting } from './components/HomeGreeting';
import { DashboardToolbar } from './dashboard/components/DashboardToolbar';
import { DashboardWidgetCatalog } from './dashboard/components/DashboardWidgetCatalog';
import { HomeDashboard } from './dashboard/components/HomeDashboard';
import { DashboardProvider, useDashboard } from './dashboard/context/DashboardProvider';

/** Today: the member's assistant, what AI employees need from them, then their widgets. */
const HomeLayout = () => {
  const { isEditing } = useDashboard();

  return (
    <div className="flex h-full bg-muted/30">
      <div className="styled-scroll h-full min-w-0 flex-1 overflow-y-auto">
        {/* The top clears the button that reopens a folded rail. */}
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 pt-12 pb-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <HomeGreeting />
            <DashboardToolbar />
          </div>
          <HomeAsk />
          <HomeAiWork />
          <HomeDashboard />
        </div>
      </div>
      {isEditing && <DashboardWidgetCatalog />}
    </div>
  );
};

/** `/`: today, beside the rail `HomeShell` draws. */
export const HomePage = () => (
  <DashboardProvider>
    <HomeLayout />
  </DashboardProvider>
);
