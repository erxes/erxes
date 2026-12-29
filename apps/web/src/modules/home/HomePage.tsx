import { cn, Spinner } from 'erxes-ui';
import { Suspense } from 'react';
import { lazyNamed } from '~/lib/lazyNamed';
import { DashboardToolbar } from './dashboard/components/DashboardToolbar';
import { HomeDashboard } from './dashboard/components/HomeDashboard';
import { DashboardProvider, useDashboard } from './dashboard/context/DashboardProvider';
import { useHomeChat } from './useHomeChat';

const HomeStart = lazyNamed(() => import('./components/HomeStart'), 'HomeStart');

const loadChat = () => import('./components/HomeChat');

const HomeChat = lazyNamed(loadChat, 'HomeChat');

const DashboardWidgetCatalog = lazyNamed(
  () => import('./dashboard/components/DashboardWidgetCatalog'),
  'DashboardWidgetCatalog',
);

const Loading = () => (
  <div className="flex h-full items-center justify-center bg-background">
    <Spinner />
  </div>
);

/** A box to ask, over the tiles the member adds. Arranging them, the tiles are all there is. */
const HomeLayout = () => {
  const { isEditing, items } = useDashboard();
  const { chat, ask, adopt, startOver } = useHomeChat();

  if (chat && !isEditing) {
    return (
      <div className="flex h-full bg-background">
        <HomeChat key={chat.key} chat={chat} onThreadId={adopt} onNew={startOver} />
      </div>
    );
  }

  return (
    <div className="flex h-full bg-background">
      <div className="styled-scroll h-full min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-7xl flex-col gap-6 px-5 pt-4 pb-16 sm:px-8">
          <div className="flex min-h-9 justify-end">
            <DashboardToolbar />
          </div>
          {!isEditing && (
            // The chat loads as the member turns to the box, so it is there once they ask.
            <div
              className={cn('flex flex-col', items.length > 0 ? 'py-10' : 'home-start')}
              onFocusCapture={() => void loadChat()}
            >
              <HomeStart onAsk={ask} />
            </div>
          )}
          {(isEditing || items.length > 0) && <HomeDashboard />}
        </div>
      </div>
      {isEditing && (
        <Suspense fallback={null}>
          <DashboardWidgetCatalog />
        </Suspense>
      )}
    </div>
  );
};

/** `/`: today, beside the rail `HomeShell` draws. */
export const HomePage = () => (
  <DashboardProvider>
    <Suspense fallback={<Loading />}>
      <HomeLayout />
    </Suspense>
  </DashboardProvider>
);
