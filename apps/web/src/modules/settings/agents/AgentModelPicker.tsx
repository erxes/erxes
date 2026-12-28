import type { AgentSettings, AssistantProvider } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconCheck, IconChevronDown, IconSettings } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Command, Popover } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { ProviderModelGroups } from '~/modules/assistant/ModelPicker';
import { ProviderMark } from '~/modules/assistant/ProviderMark';
import {
  providerName,
  useAssistantProviders,
  useErxesAiOnly,
  useOffered,
} from '~/modules/assistant/providers';
import { useDetour } from '~/modules/navigation/returnTrip';

type Picked = { provider: AssistantProvider; model: string };

type ModelChoice = Pick<AgentSettings, 'provider' | 'model'>;

/**
 * The models an AI employee can run on: those of the organisation's connections. `personal` names
 * the member's own providers it can't, `locked` a server that runs one model.
 */
export const useAgentModels = () => {
  const catalog = useQuery(orpc.assistant.models.queryOptions({ input: { scope: 'org' } }));
  const providers = useAssistantProviders();
  const offered = useOffered();
  const entries = catalog.data?.data ?? [];
  const listed = providers.data?.data ?? [];

  return {
    catalog,
    entries,
    failed: entries.filter((entry) => entry.error),
    personal: catalog.isSuccess
      ? listed.filter(({ provider }) => !entries.some((entry) => entry.provider === provider))
      : [],
    providersError: providers.error,
    locked: providers.data?.locked === true,
    pickedOf: ({ provider, model }: ModelChoice): Picked | null =>
      provider && model && offered(provider) ? { provider, model } : null,
    nameOf: ({ provider, model }: Picked) => {
      const group = entries.find(
        (entry) => entry.provider === provider && entry.models.some(({ id }) => id === model),
      );

      const from = group?.label ?? providerName(provider, listed);
      const name = group?.models.find(({ id }) => id === model)?.name ?? model;

      return from === name ? name : `${from} · ${name}`;
    },
  };
};

type AgentModels = ReturnType<typeof useAgentModels>;

const ModelMenu = ({
  models: { catalog, entries },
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
          {(catalog.isPending || catalog.isError) && (
            <Command.Item disabled value="status">
              {catalog.isError ? (
                <span className="text-destructive-text">{messageOf(catalog.error)}</span>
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

/** Picks the organisation's default, or one model of a provider it connected. */
export const AgentModelPicker = ({
  models,
  picked,
  disabled,
  onPick,
}: {
  models: AgentModels;
  picked: Picked | null;
  disabled: boolean;
  onPick: (choice: ModelChoice) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const [open, setOpen] = useState(false);
  const name = picked ? models.nameOf(picked) : t('model-default', "The organization's default");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={disabled}
        aria-label={`${t('model', 'Model')}: ${name}`}
        render={<Button variant="outline" className="w-full justify-between sm:w-72" />}
      >
        {picked ? (
          <ModelName models={models} picked={picked} />
        ) : (
          <span className="truncate">{name}</span>
        )}
        <IconChevronDown aria-hidden className="text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Content variant="flush" align="end" className="w-80">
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
