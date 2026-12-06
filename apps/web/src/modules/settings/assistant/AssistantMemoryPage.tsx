import { IconBrain } from '@tabler/icons-react';
import { AppBreadcrumb, PageContainer, PageHeader, ScrollArea, Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { MemoryManager } from '../agentMind/MemoryManager';
import { useAssistantMemory, useAssistantSkills } from '../agentMind/mindStores';
import { SkillsManager } from '../agentMind/SkillsManager';

const MemoryTabs = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const memory = useAssistantMemory();
  const skills = useAssistantSkills();

  return (
    <Tabs defaultValue="memory">
      <Tabs.List variant="underline" className="mb-4">
        <Tabs.Trigger value="memory">{t('tab-memory', 'Memory')}</Tabs.Trigger>
        <Tabs.Trigger value="skills">{t('tab-skills', 'Skills')}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="memory">
        <MemoryManager
          store={memory}
          label={t('auto-memory', 'Auto-memory')}
          tip={t('auto-memory-tip', 'Your assistant saves lasting facts about how you work')}
        />
      </Tabs.Content>
      <Tabs.Content value="skills">
        <SkillsManager store={skills} ownTitle={t('my-skills', 'My skills')} />
      </Tabs.Content>
    </Tabs>
  );
};

export const AssistantMemoryPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const can = useCan();

  if (!can('assistant.chat')) return <Navigate to={paths.settings.root} replace />;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('title', 'Memory & skills'),
                to: paths.settings.assistantMemory,
                icon: IconBrain,
              },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto max-w-3xl p-6">
          <MemoryTabs />
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
