import { IconSparkles } from '@tabler/icons-react';
import { Command } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useAskAssistant } from './useAskAssistant';

export const AskAssistantGroup = ({ text, onDone }: { text: string; onDone: () => void }) => {
  const { t } = useTranslation('assistant');
  const ask = useAskAssistant();
  const question = text.trim();

  if (!ask || !question) return null;

  return (
    <Command.Group heading={t('title', 'Assistant')}>
      <Command.Item
        value={`assistant:${question}`}
        onSelect={() => {
          ask(question);
          onDone();
        }}
      >
        <IconSparkles className="text-muted-foreground" />
        <span className="truncate">
          {t('search.ask', 'Ask the assistant: “{{question}}”', { question })}
        </span>
      </Command.Item>
    </Command.Group>
  );
};
