import type { AssistantProvider, AssistantProviderModels } from '@erxes/core-contract';
import { IconCheck, IconChevronDown, IconSettings } from '@tabler/icons-react';
import { Button, Command, IconTip, Popover } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDetour } from '~/modules/navigation/returnTrip';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { useErxesAiOnly, useProviderName } from './providers';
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

const ModelList = ({ state, onDone }: { state: ModelRunState; onDone: () => void }) => {
  const { t } = useTranslation('assistant');
  const detour = useDetour();
  const canManage = useCan()('assistant.manage');
  const erxesAiOnly = useErxesAiOnly();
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
        {canManage && !erxesAiOnly && (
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

export const ModelPicker = ({ state, disabled }: { state: ModelRunState; disabled: boolean }) => {
  const { t } = useTranslation('assistant');
  const [open, setOpen] = useState(false);
  const providerLabel = useProviderName();
  const { run, locked } = state;

  const model =
    run?.label ??
    (run && locked ? providerLabel(run.provider) : t('model.default', 'default model'));

  const from = run && !locked ? (run.source ?? providerLabel(run.provider)) : null;
  const source = from && from !== model ? `${from} · ` : '';
  const name = run ? `${source}${model}` : t('model.no-key', 'No provider');

  return (
    <Popover open={!locked && open} onOpenChange={(next) => !locked && setOpen(next)}>
      <IconTip label={name}>
        <Popover.Trigger
          disabled={disabled || !run || locked}
          aria-label={t('model.label', 'Model: {{name}}', { name })}
          render={<Button variant="ghost" size="sm" tone="muted" className="h-8 min-w-0" />}
        >
          {run && <ProviderMark provider={run.provider} name={providerLabel(run.provider)} />}
          <span className="truncate">{name}</span>
          {!locked && <IconChevronDown aria-hidden className="size-3.5 shrink-0" />}
        </Popover.Trigger>
      </IconTip>
      {!locked && (
        <Popover.Content variant="flush" align="end" className="w-80">
          <ModelList state={state} onDone={() => setOpen(false)} />
        </Popover.Content>
      )}
    </Popover>
  );
};
