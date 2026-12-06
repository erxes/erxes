import type { AgentSettings } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { Button, Collapsible } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useOffered } from '~/modules/assistant/providers';
import { usePlan } from '~/modules/saas/usePlan';
import { AgentExtraFields, WordsFields } from './AgentFields';
import { TEAM_STARTERS, type TeamStarter } from './teamStarters';

const useOptionsSummary = (draft: AgentSettings, aiLocked: boolean | undefined) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const offered = useOffered();
  const portals = useQuery(orpc.portals.list.queryOptions({ enabled: !draft.inTeam }));

  const portalName = !draft.inTeam
    ? (portals.data?.data.find((portal) => portal.id === draft.portalId)?.name ??
      t('portal-none', 'No portal'))
    : null;

  const modelSummary = aiLocked
    ? null
    : draft.provider && draft.model && offered(draft.provider)
      ? draft.model
      : t('summary-default-model', 'Default model');

  return [
    portalName,
    modelSummary,
    draft.memory ? t('summary-memory-on', 'Memory on') : t('summary-memory-off', 'Memory off'),
    draft.web ? t('summary-web-on', 'Web on') : null,
  ]
    .filter(Boolean)
    .join(' · ');
};

const MoreOptions = ({
  draft,
  defaultOpen,
  onChange,
}: {
  draft: AgentSettings;
  defaultOpen: boolean;
  onChange: (draft: AgentSettings) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const plan = usePlan();
  const summary = useOptionsSummary(draft, plan.data?.aiLocked);

  return (
    <div className="rounded-lg border">
      <Collapsible defaultOpen={defaultOpen}>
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
          <div className="space-y-4 border-t p-4">
            <AgentExtraFields draft={draft} onChange={onChange} />
          </div>
        </Collapsible.Panel>
      </Collapsible>
    </div>
  );
};

export const NewAgentFields = ({
  draft,
  needsPortal = false,
  onChange,
  onStarter,
}: {
  draft: AgentSettings;
  needsPortal?: boolean;
  onChange: (draft: AgentSettings) => void;
  onStarter?: (starter: TeamStarter) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <div className="space-y-4">
      {draft.inTeam && onStarter && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{t('starters', 'Starters')}</span>
          {TEAM_STARTERS.map((starter) => (
            <Button
              key={starter.id}
              type="button"
              size="sm"
              variant={draft.name === starter.name ? 'secondary' : 'outline'}
              onClick={() => onStarter(starter)}
            >
              {t(`starter.${starter.id}`, starter.label)}
            </Button>
          ))}
        </div>
      )}
      <WordsFields draft={draft} rows={5} onChange={onChange} />
      <MoreOptions
        draft={draft}
        defaultOpen={!draft.inTeam && needsPortal && !draft.portalId}
        onChange={onChange}
      />
    </div>
  );
};
