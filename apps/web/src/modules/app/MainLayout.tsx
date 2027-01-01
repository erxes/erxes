import type { Appearance } from '@erxes/core-contract/authAppearance';
import { cn, ListViewsProvider, Sidebar } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { type PropsWithChildren, Suspense } from 'react';
import { PageOutlet } from '~/components/CrashBoundary';
import { lazyNamed } from '~/lib/lazyNamed';
import { useLiveUpdates } from '~/lib/live';
import {
  useMemberAppearance,
  useNarrowScreen,
  useShownLayout,
} from '~/modules/appearance/useAppearance';
import { AssistantHost } from '~/modules/assistant/AssistantHost';
import { pickingState } from '~/modules/assistant/pickerSession';
import { ChatHost } from '~/modules/chat/ChatHost';
import { useDesktopNotifications } from '~/modules/notifications/useDesktopNotifications';
import { useImportantToasts } from '~/modules/notifications/useImportantToasts';
import { usePluginTranslations } from '~/modules/plugins/pluginText';
import { CoreTab } from '~/modules/navigation/CoreTab';
import { LicenseBanner } from '~/modules/license/LicenseBanner';
import { PlanBanner } from '~/modules/saas/PlanBanner';
import { SupportBanner } from '~/modules/saas/SupportBanner';
import { useSettingsReturn } from '~/modules/settings/components/settingsReturn';
import { PanelRecordOpener } from '~/modules/side-panel/PanelRecordOpener';
import { SidePanelLayout } from '~/modules/side-panel/SidePanelLayout';
import { LIST_VIEWS } from '~/modules/views/listViews';

/** Plugins' floating widgets, a chunk of their own so the shell stays as small. */
const PluginFloatingWidgets = lazyNamed(
  () => import('~/modules/plugins/PluginFloatingWidgets'),
  'PluginFloatingWidgets',
);

/** The frame around a Notch or Sidebar layout, loaded only by members who chose one. */
const FrameBackdrop = lazyNamed(
  () => import('~/modules/appearance/FrameBackdrop'),
  'FrameBackdrop',
);

const ReturnTrip = lazyNamed(
  () => import('~/modules/navigation/returnTrip').then((trip) => ({ ReturnTrip: trip.ReturnTrip })),
  'ReturnTrip',
);

const PhoneTabs = lazyNamed(() => import('~/modules/navigation/PhoneTabs'), 'PhoneTabs');

const PickerBar = lazyNamed(() => import('~/modules/assistant/PickerBar'), 'PickerBar');

/** The bar for selecting parts of the page for a chat, loaded the first time it is used. */
const PickerHost = () => {
  const picking = useAtomValue(pickingState);

  return (
    picking && (
      <Suspense fallback={null}>
        <PickerBar limit={picking.limit} />
      </Suspense>
    )
  );
};

type Layout = Appearance['layout'];

type Edge = Appearance['navPosition'];

/** The tabs come first (top, left) or last (bottom, right) along the frame. */
const LAYOUT_DIRECTION: Record<Layout, Record<Edge, string>> = {
  default: { start: 'flex-col', end: 'flex-col' },
  notch: { start: 'flex-col', end: 'flex-col-reverse' },
  sidebar: { start: 'flex-row', end: 'flex-row-reverse' },
};

const CARD_MARGIN: Record<Layout, Record<Edge, string>> = {
  default: { start: '', end: '' },
  notch: { start: 'mx-2 mb-2', end: 'mx-2 mt-2' },
  sidebar: { start: 'my-2 mr-2', end: 'my-2 ml-2' },
};

/** What pages, core's and plugins',and plugins' floating widgets draw inside. */
const PageProviders = ({ children }: PropsWithChildren) => (
  <ListViewsProvider views={LIST_VIEWS}>
    <PanelRecordOpener>{children}</PanelRecordOpener>
  </ListViewsProvider>
);

/** The open page with the panels beside it: what the page picker selects parts of. */
const PageArea = () => (
  <div
    data-pick-area
    className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden print:block print:overflow-visible"
  >
    <div className="relative flex min-h-0 min-w-0 flex-1 print:block">
      <main
        id="main-content"
        tabIndex={-1}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background outline-none print:block print:overflow-visible"
      >
        <PageProviders>
          <PageOutlet />
        </PageProviders>
      </main>
      <div className="contents print:hidden">
        <AssistantHost />
        <ChatHost />
      </div>
    </div>
    <div className="contents print:hidden">
      <SidePanelLayout />
    </div>
  </div>
);

/**
 * The signed-in frame: the top bar, then the open
 * app, which draws its own sidebar (AppLayout) or, for plugins, everything. Plugins' floating
 * widgets sit beside it, so a navigation keeps them mounted.
 */
export const MainLayout = () => {
  // Inbox and timelines update as changes happen (one stream per browser).
  useLiveUpdates();
  // New inbox items as desktop notifications, when the member turned them on.
  useDesktopNotifications();
  // Important ones arriving now as a toast too.
  useImportantToasts();
  useSettingsReturn();
  // Plugins' words from their manifests, in the member's language.
  usePluginTranslations();

  const appearance = useMemberAppearance();
  const layout = useShownLayout();
  const phone = useNarrowScreen();
  const framed = layout !== 'default';
  const atEnd = framed && appearance.navPosition === 'end';

  // On paper the page prints alone and runs its full length: the frame around it is hidden and
  // every box that scrolls on screen lets its content flow.
  return (
    <Sidebar.Provider
      data-framed={framed}
      className="group/layout relative h-svh w-full overflow-hidden print:block print:h-auto print:overflow-visible"
      sidebarKeyboardShortcut={false}
    >
      <div
        className={cn(
          'relative flex min-w-0 flex-1 overflow-hidden print:block print:overflow-visible',
          LAYOUT_DIRECTION[layout][atEnd ? 'end' : 'start'],
        )}
      >
        {framed && (
          <div className="contents print:hidden">
            <Suspense fallback={null}>
              <FrameBackdrop color={appearance.frameColor} still={!appearance.animate} />
            </Suspense>
          </div>
        )}
        <div className="contents print:hidden">
          <CoreTab vertical={layout === 'sidebar'} atEnd={atEnd} />
        </div>
        <div
          className={cn(
            'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible',
            // Framed, the app is a card on the frame's ground, clear of the edge the tabs sit on.
            framed &&
              'rounded-md bg-background shadow-sm print:m-0 print:rounded-none print:shadow-none',
            framed && CARD_MARGIN[layout][appearance.navPosition],
          )}
        >
          <div className="contents print:hidden">
            <PlanBanner />
            <LicenseBanner />
            <SupportBanner />
          </div>
          <PageArea />
          <Suspense fallback={null}>
            <ReturnTrip />
          </Suspense>
          <PickerHost />
        </div>
        {phone && (
          <div className="contents print:hidden">
            <Suspense fallback={<div className="h-14 shrink-0 border-t bg-sidebar" />}>
              <PhoneTabs />
            </Suspense>
          </div>
        )}
      </div>
      <div className="contents print:hidden">
        <PageProviders>
          <Suspense fallback={null}>
            <PluginFloatingWidgets />
          </Suspense>
        </PageProviders>
      </div>
    </Sidebar.Provider>
  );
};
