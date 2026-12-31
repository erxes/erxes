import type { AgentSettings, AssistantProvider } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconCheck, IconChevronDown, IconSettings } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Command, Popover } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { hasChoices, ProviderModelGroups } from '~/modules/assistant/ModelPicker';
import { ProviderMark } from '~/modules/assistant/ProviderMark';
import {
  catalogModelLabel,
  useAssistantProviders,
  useErxesAiOnly,
  useOffered,
} from '~/modules/assistant/providers';
import { useDetour } from '~/modules/navigation/returnTrip';
import { usePlan } from '~/modules/saas/usePlan';

type Picked = { provider: AssistantProvider; model: string };

type ModelChoice = Pick<AgentSettings, 'provider' | 'model'>;

/**
 * The models an AI employee can run on: those of the organisation's connected AI providers.
 * `locked`: the plan or the server picks the model. Offered while the plan loads: the server
 * refuses a pick on a plan that manages the model.
 */
export const useAgentModels = () => {
  const catalog = useQuery(orpc.assistant.models.queryOptions());
  const providers = useAssistantProviders();
  const offered = useOffered();
  const aiLocked = usePlan().data?.aiLocked === true;
  const entries = catalog.data?.data ?? [];
  const listed = providers.data?.data ?? [];
  const locked = aiLocked || providers.data?.locked === true;
  const error = catalog.error ?? providers.error;

  return {
    loading: catalog.isPending,
    error,
    entries,
    failed: entries.filter((entry) => entry.error),
    locked,
    /** Whether an agent that runs on `runsOn` has another model to move to, or a failure to read. */
    choosable: (runsOn: Picked | null) =>
      (error !== null && !locked) ||
      hasChoices({ entries, locked, canManageProviders: false, run: runsOn }),
    pickedOf: ({ provider, model }: ModelChoice): Picked | null =>
      provider && model && offered(provider) ? { provider, model } : null,
    nameOf: (choice: Picked) => catalogModelLabel(entries, listed, choice),
  };
};

type AgentModels = ReturnType<typeof useAgentModels>;

const ModelMenu = ({
  models: { loading, error, entries },
  picked,
  onPick,
}: {
  models: AgentModels;
  picked: Picked | null;
  onPick: (choice: ModelChoice) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const detour = useDetour();
  const erxesAiOnly = useErxesAiOnly();

  return (
    <Command>
      <Command.Input placeholder={t('model-search', 'Find a model')} />
      <Command.List className="max-h-popup">
        <Command.Empty>{t('model-none', 'No model matches.')}</Command.Empty>
        <Command.Group>
          <Command.Item value="default" onSelect={() => onPick({ provider: null, model: null })}>
            <span className="min-w-0 flex-1 truncate">
              {t('model-default', "The organization's default")}
            </span>
            {!picked && <IconCheck aria-hidden className="size-4" />}
          </Command.Item>
          {(loading || error) && (
            <Command.Item disabled value="status">
              {error ? (
                <span className="text-destructive-text">{messageOf(error)}</span>
              ) : (
                t('model-loading', 'Loading models…')
              )}
            </Command.Item>
          )}
        </Command.Group>
        <ProviderModelGroups
          entries={entries}
          current={picked}
          onPick={(provider, model) => onPick({ provider, model })}
        />
        {!erxesAiOnly && (
          <>
            <Command.Separator />
            <Command.Group>
              <Command.Item
                value="manage-providers"
                onSelect={() => detour(paths.settings.aiIntegrations, t('model', 'Model'))}
              >
                <IconSettings aria-hidden />
                {t('manage-providers', 'Manage AI providers')}
              </Command.Item>
            </Command.Group>
          </>
        )}
      </Command.List>
    </Command>
  );
};

/** A model by name, beside its provider's logo. */
export const ModelName = ({ models, picked }: { models: AgentModels; picked: Picked }) => {
  const name = models.nameOf(picked);

  return (
    <span className="flex min-w-0 items-center gap-2">
      <ProviderMark provider={picked.provider} name={name} />
      <span className="truncate">{name}</span>
    </span>
  );
};

const TRIGGERS = {
  field: <Button variant="outline" className="w-full justify-between sm:w-72" />,
  toolbar: <Button variant="ghost" size="sm" tone="muted" className="h-8 min-w-0" />,
};

/** Picks the organisation's default, or one model of a provider it connected. */
export const AgentModelPicker = ({
  models,
  picked,
  shown = picked,
  look = 'field',
  disabled,
  onPick,
}: {
  models: AgentModels;
  picked: Picked | null;
  /** The model the button names; null names the organisation's default. */
  shown?: Picked | null;
  look?: keyof typeof TRIGGERS;
  disabled: boolean;
  onPick: (choice: ModelChoice) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const [open, setOpen] = useState(false);
  const name = shown ? models.nameOf(shown) : t('model-default', "The organization's default");

  // An answer someone else starts closes the menu; it stays closed when the answer ends.
  if (disabled && open) setOpen(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={disabled}
        aria-label={`${t('model', 'Model')}: ${name}`}
        render={TRIGGERS[look]}
      >
        {shown ? (
          <ModelName models={models} picked={shown} />
        ) : (
          <span className="truncate">{name}</span>
        )}
        <IconChevronDown aria-hidden className="text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Content
        variant="flush"
        align="end"
        className="w-80"
        aria-label={t('model', 'Model')}
      >
        <ModelMenu
          models={models}
          picked={picked}
          onPick={(choice) => {
            onPick(choice);
            setOpen(false);
          }}
        />
      </Popover.Content>
    </Popover>
  );
};
