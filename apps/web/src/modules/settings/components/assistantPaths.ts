import { type Icon, IconBrain, IconPlug, IconRobot, IconSparkles } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { useErxesAiOnly } from '~/modules/assistant/providers';
import { useCan } from '~/modules/auth/session';
import { useMayOpenIntegrations } from '../integrations/catalog';

export const useSettingsAssistantPaths = (): { name: string; to: string; icon: Icon }[] => {
  const { t } = useTranslation('common', { keyPrefix: 'sidebar' });
  const can = useCan();
  const mayOpenIntegrations = useMayOpenIntegrations();
  const erxesAiOnly = useErxesAiOnly();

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
            name: t('assistant-connectors', 'Connectors'),
            to: paths.settings.assistantConnectors,
            icon: IconPlug,
          },
        ]
      : []),
    ...(can('assistant.manage') && mayOpenIntegrations && !erxesAiOnly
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
