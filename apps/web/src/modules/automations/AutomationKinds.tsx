import type { Automation, AutomationDefinition } from '@erxes/core-contract';
import { IconBolt, IconPlus, IconSparkles } from '@tabler/icons-react';
import { Button, Empty, Tabs } from 'erxes-ui';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';

type Kind = Automation['kind'];

const KINDS = ['flow', 'ai'] as const;

const AI_STARTER: AutomationDefinition = {
  trigger: { kind: 'schedule', every: 'week', at: '09:00', weekdays: [1] },
  steps: [{ id: 'ai', type: 'ai', agentId: '', goal: '' }],
  reentry: 'always',
};

export const useKind = () =>
  useQueryState(
    'kind',
    parseAsStringLiteral(KINDS).withDefault('flow').withOptions({ history: 'replace' }),
  );

export const KindTabs = ({ kind, onKind }: { kind: Kind; onKind: (kind: Kind) => void }) => {
  const { t } = useTranslation('automations');

  return (
    <Tabs value={kind} onValueChange={(next) => onKind(next === 'ai' ? 'ai' : 'flow')}>
      <Tabs.List>
        <Tabs.Trigger value="flow">
          <IconBolt className="size-4" />
          {t('flows', 'Flows')}
        </Tabs.Trigger>
        <Tabs.Trigger value="ai">
          <IconSparkles className="size-4" />
          {t('ai-workflows', 'AI workflows')}
        </Tabs.Trigger>
      </Tabs.List>
    </Tabs>
  );
};

export const NewAiWorkflow = ({
  disabled,
  onCreate,
}: {
  disabled: boolean;
  onCreate: (input: { name: string; definition: AutomationDefinition }) => void;
}) => {
  const { t } = useTranslation('automations');

  return (
    <Button
      disabled={disabled}
      onClick={() =>
        onCreate({ name: t('untitled-ai', 'Untitled AI workflow'), definition: AI_STARTER })
      }
    >
      <IconPlus />
      {t('new-ai', 'New AI workflow')}
    </Button>
  );
};

export const NoAutomations = ({ kind }: { kind: Kind }) => {
  const { t } = useTranslation('automations');

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">{kind === 'ai' ? <IconSparkles /> : <IconBolt />}</Empty.Media>
        <Empty.Title>
          {kind === 'ai' ? t('ai-empty', 'No AI workflows yet') : t('empty', 'No automations yet')}
        </Empty.Title>
        <Empty.Description>
          {kind === 'ai'
            ? t('ai-empty-description', 'When something happens, an AI employee does the work.')
            : t(
                'empty-description',
                'When something happens — a customer is created, a plugin event fires — do the busywork for you.',
              )}
        </Empty.Description>
      </Empty.Header>
    </Empty>
  );
};
