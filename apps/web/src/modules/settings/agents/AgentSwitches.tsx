import type { AgentSettings } from '@erxes/core-contract';
import { IconWorld } from '@tabler/icons-react';
import { Form, Switch } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MindToggle } from '../agentMind/MemoryManager';

export const AgentSwitches = ({
  draft,
  onChange,
}: {
  draft: AgentSettings;
  onChange: (draft: AgentSettings) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { t: tm } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <>
      <Form.Section title={t('web', 'Web')}>
        <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2 text-sm">
          <span className="flex items-center gap-2">
            <IconWorld className="size-4 text-muted-foreground" />
            {t('web-label', 'Search the web and read pages')}
          </span>
          <Switch checked={draft.web} onCheckedChange={(web) => onChange({ ...draft, web })} />
        </label>
      </Form.Section>
      <Form.Section title={tm('tab-memory', 'Memory')}>
        <MindToggle
          label={tm('agent-memory', 'Remember facts across conversations')}
          tip={tm('agent-memory-tip', 'Customer facts stay with that customer')}
          checked={draft.memory}
          onChange={(memory) => onChange({ ...draft, memory })}
        />
      </Form.Section>
    </>
  );
};
