import { type Icon, IconBrain, IconPlug, IconRobot, IconSparkles } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { usePlan } from '~/modules/saas/usePlan';
import { useMayOpenIntegrations } from '../integrations/catalog';

export const useSettingsAssistantPaths = (): { name: string; to: string; icon: Icon }[] => {
  const { t } = useTranslation('common', { keyPrefix: 'sidebar' });
  const can = useCan();
  const mayOpenIntegrations = useMayOpenIntegrations();
  const plan = usePlan().data;

  return [
    ...(can('assistant.manage')
      ? [
          {
            name: t('assistant-model', 'Model'),
            to: paths.settings.assistantModel,
            icon: IconSparkles,
          },
        ]
      : []),
    ...(can('assistant.chat')
      ? [
          { name: t('agents', 'AI employees'), to: paths.settings.agents, icon: IconRobot },
          {
            name: t('assistant-memory', 'Memory & skills'),
            to: paths.settings.assistantMemory,
            icon: IconBrain,
          },
          {
            name: t('assistant-connectors', 'Connectors'),
            to: paths.settings.assistantConnectors,
            icon: IconPlug,
          },
        ]
      : []),
    ...(can('assistant.manage') && mayOpenIntegrations && plan && !plan.saas && !plan.aiLocked
      ? [
          {
            name: t('ai-providers', 'AI providers'),
            to: paths.settings.aiIntegrations,
            icon: IconBrain,
          },
        ]
      : []),
  ];
};
