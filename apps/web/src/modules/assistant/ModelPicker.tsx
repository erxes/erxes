import type { AssistantProvider, AssistantProviderModels } from '@erxes/core-contract';
import { IconCheck, IconChevronDown, IconSettings } from '@tabler/icons-react';
import { Button, Command, IconTip, Popover } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDetour } from '~/modules/navigation/returnTrip';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { formatModelLabel, useErxesAiOnly, useProviderName } from './providers';
import { ProviderMark } from './ProviderMark';
import type { ModelRunState } from './useModelRun';

/** Each provider's models as command groups, with why its list is empty when it is. */
export const ProviderModelGroups = ({
  entries,
  current,
  onPick,
}: {
  entries: AssistantProviderModels[];
  current: { provider: AssistantProvider; model: string | undefined } | null;
  onPick: (provider: AssistantProvider, model: string) => void;
}) =>
  entries.map((entry) => (
    <Command.Group
      key={`${entry.provider}:${entry.label}`}
      heading={
        <span className="flex items-center gap-2">
          <ProviderMark provider={entry.provider} name={entry.label} />
          {entry.label}
        </span>
      }
    >
      {entry.error && (
        <Command.Item disabled value={`${entry.provider}-error`}>
          <span className="text-destructive-text">{entry.error}</span>
        </Command.Item>
      )}
      {entry.models.map((model) => (
        <Command.Item
          key={model.id}
          value={`${entry.label} ${entry.provider} ${model.id} ${model.name ?? ''}`}
          onSelect={() => onPick(entry.provider, model.id)}
        >
          <span className="min-w-0 flex-1 truncate">{model.name ?? model.id}</span>
          {current?.provider === entry.provider && current.model === model.id && (
            <IconCheck aria-hidden className="size-4" />
          )}
        </Command.Item>
      ))}
    </Command.Group>
  ));

const ModelList = ({
  state,
  canManageProviders,
  onDone,
}: {
  state: ModelRunState;
  canManageProviders: boolean;
  onDone: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const detour = useDetour();
  const { run, entries, setPicked, picked } = state;

  return (
    <Command>
      <Command.Input placeholder={t('model.search', 'Find a model')} />
      <Command.List className="max-h-popup">
        <Command.Empty>{t('model.none', 'No model matches.')}</Command.Empty>
        <ProviderModelGroups
          entries={entries}
          current={run}
          onPick={(provider, model) => {
            setPicked({ ...picked, provider, model });
            onDone();
          }}
        />
        {canManageProviders && (
          <>
            <Command.Separator />
            <Command.Group>
              <Command.Item
                value="manage-providers"
                onSelect={() => detour(paths.settings.aiIntegrations)}
              >
                <IconSettings aria-hidden />
                {t('model.manage', 'Manage AI providers')}
              </Command.Item>
            </Command.Group>
          </>
        )}
      </Command.List>
    </Command>
  );
};

/** Whether the menu has anything to change: another model, a provider to fix or one to connect. */
export const hasChoices = ({
  entries,
  locked,
  canManageProviders,
  run,
}: {
  entries: AssistantProviderModels[];
  locked: boolean;
  canManageProviders: boolean;
  run: { provider: AssistantProvider; model: string | undefined } | null;
}) => {
  if (locked) return false;

  const models = entries.flatMap((entry) =>
    entry.models.map((model) => ({ provider: entry.provider, id: model.id })),
  );

  const onlyCurrent =
    models.length === 1 && run?.provider === models[0]?.provider && run?.model === models[0]?.id;

  return (
    (models.length > 0 && !onlyCurrent) ||
    entries.some((entry) => entry.error !== null) ||
    canManageProviders
  );
};

export const ModelPicker = ({ state, disabled }: { state: ModelRunState; disabled: boolean }) => {
  const { t } = useTranslation('assistant');
  const [open, setOpen] = useState(false);
  const canManage = useCan()('assistant.manage');
  const erxesAiOnly = useErxesAiOnly();
  const canManageProviders = canManage && !erxesAiOnly;
  const providerLabel = useProviderName();
  const { run, entries, locked } = state;

  const model =
    run?.label ??
    (run && locked ? providerLabel(run.provider) : t('model.default', 'default model'));

  const from = run && !locked ? (run.source ?? providerLabel(run.provider)) : null;
  const label = formatModelLabel(from, model);
  const canOpen = Boolean(run) && hasChoices({ entries, locked, canManageProviders, run });
  const name = run ? label : t('model.no-key', 'No provider');

  return (
    <Popover open={canOpen && open} onOpenChange={(next) => canOpen && setOpen(next)}>
      <IconTip label={name}>
        <Popover.Trigger
          disabled={disabled || !canOpen}
          aria-label={t('model.label', 'Model: {{name}}', { name })}
          render={<Button variant="ghost" size="sm" tone="muted" className="h-8 min-w-0" />}
        >
          {run && <ProviderMark provider={run.provider} name={providerLabel(run.provider)} />}
          <span className="truncate">{name}</span>
          {canOpen && <IconChevronDown aria-hidden className="size-3.5 shrink-0" />}
        </Popover.Trigger>
      </IconTip>
      {canOpen && (
        <Popover.Content
          variant="flush"
          align="end"
          className="w-80"
          aria-label={t('model.label', 'Model: {{name}}', { name })}
        >
          <ModelList
            state={state}
            canManageProviders={canManageProviders}
            onDone={() => setOpen(false)}
          />
        </Popover.Content>
      )}
    </Popover>
  );
};
