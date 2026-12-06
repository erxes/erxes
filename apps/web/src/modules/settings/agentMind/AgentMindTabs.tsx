import { Badge, Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemoryManager } from './MemoryManager';
import { useAgentMemory, useAgentSkills } from './mindStores';
import { SkillsManager } from './SkillsManager';

const Counted = ({ label, count }: { label: string; count: number }) => (
  <>
    {label}
    {count > 0 && (
      <Badge variant="muted" size="sm">
        {count}
      </Badge>
    )}
  </>
);

export const useAgentMindTabs = (agent: { id: string; memory: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const memory = useAgentMemory(agent.id, agent.memory);
  const skills = useAgentSkills(agent.id);

  return [
    {
      trigger: (
        <Tabs.Trigger key="memory" value="memory">
          <Counted label={t('tab-memory', 'Memory')} count={memory.rows?.length ?? 0} />
        </Tabs.Trigger>
      ),
      content: (
        <Tabs.Content key="memory" value="memory">
          <MemoryManager
            store={memory}
            label={t('agent-memory', 'Remember facts across conversations')}
            tip={t('agent-memory-tip', 'Customer facts stay with that customer')}
          />
        </Tabs.Content>
      ),
    },
    {
      trigger: (
        <Tabs.Trigger key="skills" value="skills">
          <Counted label={t('tab-skills', 'Skills')} count={skills.own?.length ?? 0} />
        </Tabs.Trigger>
      ),
      content: (
        <Tabs.Content key="skills" value="skills">
          <SkillsManager store={skills} ownTitle={t('agent-skills', 'Its skills')} />
        </Tabs.Content>
      ),
    },
  ];
};
