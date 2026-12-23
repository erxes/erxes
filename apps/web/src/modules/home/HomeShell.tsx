import { AppLayout } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PageOutlet } from '~/components/CrashBoundary';
import { HomeRail, useHomeRailFooter } from './components/HomeRail';
import { HOME_NS } from './i18n';

/** Home's rail beside the page it opened: today, or one of the AI employees it lists. */
export const HomeShell = () => {
  const { t } = useTranslation(HOME_NS);
  const footer = useHomeRailFooter();

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <AppLayout id="home" title={t('rail.title')} sidebar={<HomeRail />} footer={footer}>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <PageOutlet />
        </div>
      </AppLayout>
    </div>
  );
};
