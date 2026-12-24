import type { AgentSettings } from '@erxes/core-contract';
import { Collapsible } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useOffered } from '~/modules/assistant/providers';
import { usePlan } from '~/modules/saas/usePlan';
import { AgentOptions } from './AgentFields';

const useOptionsSummary = (draft: AgentSettings, aiLocked: boolean | undefined) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const offered = useOffered();

  const modelSummary = aiLocked
    ? null
    : draft.provider && draft.model && offered(draft.provider)
      ? draft.model
      : t('summary-default-model', 'Default model');

  return [
    modelSummary,
    draft.memory ? t('summary-memory-on', 'Memory on') : t('summary-memory-off', 'Memory off'),
    draft.web ? t('summary-web-on', 'Web on') : null,
  ]
    .filter(Boolean)
    .join(' · ');
};

/** Model, the web, memory and its monthly limit: right as they are for most, so folded. */
export const AgentMoreOptions = ({
  draft,
  used,
  onChange,
}: {
  draft: AgentSettings;
  used: number;
  onChange: (draft: AgentSettings) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const plan = usePlan();
  const summary = useOptionsSummary(draft, plan.data?.aiLocked);

  return (
    <div className="rounded-lg border bg-background">
      <Collapsible>
        <Collapsible.Trigger className="w-full">
          <span className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-muted/50">
            <span className="flex shrink-0 items-center gap-2 font-medium">
              <span className="text-muted-foreground">
                <Collapsible.TriggerIcon className="size-3.5" />
              </span>
              {t('more-options', 'More options')}
            </span>
            <span className="truncate text-xs text-muted-foreground">{summary}</span>
          </span>
        </Collapsible.Trigger>
        <Collapsible.Panel>
          <div className="border-t px-1">
            <AgentOptions draft={draft} used={used} onChange={onChange} />
          </div>
        </Collapsible.Panel>
      </Collapsible>
    </div>
  );
};
