import { messageOf } from '@erxes/core-contract/client';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { useErxesAiOnly } from '~/modules/assistant/providers';
import { DetourLink } from '~/modules/navigation/returnTrip';
import { usePlan } from '~/modules/saas/usePlan';
import { AgentModelPicker, ModelName, useAgentModels } from './AgentModelPicker';
import type { SavedAgent } from './savedAgent';
import { SettingRow, SettingValue } from './SettingRow';
import type { SaveAgent } from './useSaveAgent';

type AgentModels = ReturnType<typeof useAgentModels>;

/** Why a provider the member connected offers no model here, and where to fix it. */
const ProviderNotes = ({
  models: { catalog, failed, personal, providersError },
  manages,
}: {
  models: AgentModels;
  manages: boolean;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const erxesAiOnly = useErxesAiOnly();
  const error = catalog.error ?? providersError;

  if (!error && !failed.length && !personal.length) return null;

  return (
    <div className="space-y-1.5 rounded-lg bg-muted px-3 py-2.5 text-xs">
      {error && (
        <p role="alert" className="text-destructive-text">
          {messageOf(error)}
        </p>
      )}
      {failed.map(({ provider, label, error: reason }) => (
        <p key={provider} className="text-destructive-text">
          {label}: {reason}
        </p>
      ))}
      {personal.length > 0 && (
        <p>
          {t(
            'model-personal',
            "Connected only for you: {{providers}}. AI employees run on the organization's providers.",
            { providers: personal.map(({ label }) => label).join(', ') },
          )}
        </p>
      )}
      {manages && !erxesAiOnly && (
        <DetourLink
          to={paths.settings.aiIntegrations}
          back={t('model', 'Model')}
          className="inline-block font-medium text-primary-text hover:underline"
        >
          {t('manage-providers', 'Manage AI providers')}
        </DetourLink>
      )}
    </div>
  );
};

/** What it runs on now: one model it always uses, or whatever the organisation's default is. */
export const AgentModelRow = ({
  saved,
  manages,
  save,
}: {
  saved: SavedAgent;
  manages: boolean;
  save: SaveAgent;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const models = useAgentModels();
  // Offered while the plan loads: the server refuses a pick on a plan that manages the model.
  const managed = usePlan().data?.aiLocked === true || models.locked;
  const picked = models.pickedOf(save.shown);
  const { runsOn } = saved;

  const now = managed
    ? t('model-managed', 'Your workspace plan manages the model.')
    : !runsOn
      ? picked
        ? t('model-disconnected', "Its provider isn't connected for the organization.")
        : t('model-no-providers', 'No AI provider is connected for the organization.')
      : picked
        ? t('model-always', 'It always uses this model.')
        : t('model-runs-on', 'Runs on {{model}}', { model: models.nameOf(runsOn) });

  return (
    <SettingRow
      label={t('model', 'Model')}
      text={now}
      warning={!runsOn}
      note={managed ? null : <ProviderNotes models={models} manages={manages} />}
    >
      {manages && !managed ? (
        <AgentModelPicker
          models={models}
          picked={picked}
          disabled={save.pending}
          onPick={save.change}
        />
      ) : (
        <SettingValue>
          {picked && !managed ? (
            <ModelName models={models} picked={picked} />
          ) : (
            t('model-default', "The organization's default")
          )}
        </SettingValue>
      )}
    </SettingRow>
  );
};
