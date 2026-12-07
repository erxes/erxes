import { useLocation } from 'react-router-dom';
import { PageOutlet } from '~/components/CrashBoundary';
import { usePluginTranslations } from '~/modules/plugins/pluginText';
import { MainLayout, PageProviders } from './MainLayout';

/**
 * A page under an app's `print` segment (`/<app>/print/...`) opens in its own browser tab to
 * print: core's top bar, side panels and assistant stay out, and app tabs never remember it.
 */
const isPrintPath = (pathname: string) => pathname.split('/').slice(2).includes('print');

/** The page alone, full height, in the plugin's words. */
const PrintLayout = () => {
  usePluginTranslations();

  return (
    <main id="main-content" className="flex h-svh w-full flex-col overflow-hidden bg-background">
      <PageProviders>
        <PageOutlet />
      </PageProviders>
    </main>
  );
};

/** The signed-in frame for the address: the print page alone, or the main layout. */
export const AppFrame = () =>
  isPrintPath(useLocation().pathname) ? <PrintLayout /> : <MainLayout />;
