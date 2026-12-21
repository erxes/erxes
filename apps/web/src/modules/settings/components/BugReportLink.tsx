import { IconArrowUpRight, IconBug } from '@tabler/icons-react';
import { Sidebar } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { usePlan } from '~/modules/saas/usePlan';

export function BugReportLink() {
  const { t } = useTranslation('common', { keyPrefix: 'sidebar' });
  const url = usePlan().data?.bugReportUrl;

  if (!url) return null;

  const label = t('bug-report', 'Bug report');

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        render={<a href={url} target="_blank" rel="noopener noreferrer" aria-label={label} />}
      >
        <IconBug className="text-accent-foreground" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <IconArrowUpRight className="ml-auto text-muted-foreground" />
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  );
}
