import { IconPlus } from '@tabler/icons-react';
import { AppBreadcrumb, buttonVariants, PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { AiTeamCards } from './components/HomeAiTeam';
import { HOME_NS } from './i18n';

/** `/ai-team`: every AI employee, with what each does now. */
export const AiTeamPage = () => {
  const { t } = useTranslation(HOME_NS);
  const manages = useCan()('assistant.manage');

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('rail.ai-team'), to: paths.aiTeam.root }]} />
        </PageHeader.Start>
        {manages && (
          <PageHeader.End>
            <Link to={paths.aiTeam.new} className={buttonVariants({ size: 'sm' })}>
              <IconPlus />
              {t('work.hire')}
            </Link>
          </PageHeader.End>
        )}
      </PageHeader>
      <ScrollArea className="flex-1" fitWidth>
        <div className="@container mx-auto w-full max-w-5xl p-4 sm:p-6">
          <AiTeamCards />
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
