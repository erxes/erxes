import { useTranslation } from 'react-i18next';
import { MemoryManager } from './MemoryManager';
import { useAgentMemory, useAssistantMemory } from './mindStores';

/** What an agent made here remembers. */
export const AgentMemoryManager = ({ agent }: { agent: { id: string; memory: boolean } }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <MemoryManager
      store={useAgentMemory(agent.id, agent.memory)}
      label={t('agent-memory', 'Remember facts across conversations')}
      tip={t('agent-memory-tip', 'Customer facts stay with that customer')}
    />
  );
};

/** What the member's own assistant remembers. */
export const AssistantMemoryManager = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <MemoryManager
      store={useAssistantMemory()}
      label={t('auto-memory', 'Auto-memory')}
      tip={t('auto-memory-tip', 'Your assistant saves lasting facts about how you work')}
    />
  );
};
