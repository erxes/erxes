import { messageOf } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { runsQuery } from './automationQueries';

export const EditorTabBar = ({
  automationId,
  children,
  statsError,
}: {
  automationId: string;
  children: ReactNode;
  statsError: Error | null;
}) => {
  const { t } = useTranslation('automations');
  const runs = useQuery(runsQuery(automationId)).data;

  return (
    <div className="flex items-center gap-2 border-b px-4">
      <Tabs.List variant="flush" className="h-9">
        <Tabs.Trigger value="build">{t('build', 'Build')}</Tabs.Trigger>
        <Tabs.Trigger value="runs">
          {t('runs', 'Runs')}
          {runs && ` (${runs.totalCount}${runs.totalCapped ? '+' : ''})`}
        </Tabs.Trigger>
      </Tabs.List>
      <span className="ml-auto" />
      {statsError && <span className="text-xs text-destructive-text">{messageOf(statsError)}</span>}
      {children}
    </div>
  );
};
