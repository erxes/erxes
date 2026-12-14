import type { AssistantProvider } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import {
  IconCalculator,
  IconCheck,
  IconChevronDown,
  IconPlugConnected,
  IconSparkles,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, buttonVariants, Command, Empty, Popover, Switch, useToast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DetourLink } from '~/modules/navigation/returnTrip';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { ProviderModelGroups } from '~/modules/assistant/ModelPicker';
import {
  type Listed,
  providerName,
  useAssistantProviders,
  useManagedAi,
} from '~/modules/assistant/providers';
import { InfoTip } from '~/modules/automations/builder/Field';
import { OrgSettingsPage } from './OrgSettingsPage';

type Chosen = { provider: AssistantProvider; model: string } | null;

const joined = (group: string, model: string) => (group === model ? model : `${group} · ${model}`);

const ErxesAiUnavailable = () => {
  const { t } = useTranslation('assistant');

  return (
    <Empty variant="outline" size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconPlugConnected />
        </Empty.Media>
        <Empty.Title>
          {t('erxes-ai-unavailable', 'Erxes AI is not available right now')}
        </Empty.Title>
      </Empty.Header>
    </Empty>
  );
};

const NoProvider = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'settings' });

  if (useManagedAi()) return <ErxesAiUnavailable />;

  return (
    <Empty variant="outline" size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconPlugConnected />
        </Empty.Media>
        <Empty.Title>{t('no-provider', 'No AI provider is connected')}</Empty.Title>
        <Empty.Description>
          {t(
            'no-provider-description',
            'Connect OpenAI, Anthropic or another AI provider in Integrations. The assistant and AI employees run on it.',
          )}
        </Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <DetourLink
          to={paths.settings.aiIntegrations}
          back={t('model-title', 'Model')}
          className={buttonVariants()}
        >
          {t('connect-provider', 'Connect an AI provider')}
        </DetourLink>
      </Empty.Content>
    </Empty>
  );
};

const useSaveDefault = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'settings' });
  const { toast } = useToast();
  const client = useQueryClient();

  return useMutation(
    orpc.assistant.updateSettings.mutationOptions({
      onSuccess: () => {
        toast({ title: t('model-saved', 'Default model saved') });
        void client.invalidateQueries({ queryKey: orpc.assistant.settings.key() });
      },
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );
};

const DefaultModelPicker = ({ chosen, listed }: { chosen: Chosen; listed: Listed }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'settings' });
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const valueId = useId();
  const catalog = useQuery(orpc.assistant.models.queryOptions());
  const save = useSaveDefault();

  const pick = (next: Chosen) => {
    save.mutate(
      next
        ? { defaultProvider: next.provider, defaultModel: next.model }
        : { defaultProvider: null, defaultModel: null },
    );
    setOpen(false);
  };

  const automatic = t('model-automatic', 'Automatic');

  const chosenGroup = (choice: NonNullable<Chosen>) =>
    catalog.data?.data.find(
      (entry) =>
        entry.provider === choice.provider && entry.models.some(({ id }) => id === choice.model),
    );

  const modelName = (choice: NonNullable<Chosen>) =>
    chosenGroup(choice)?.models.find((model) => model.id === choice.model)?.name ?? choice.model;

  const name = chosen
    ? joined(chosenGroup(chosen)?.label ?? providerName(chosen.provider, listed), modelName(chosen))
    : automatic;

  return (
    <section className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-center gap-1.5">
        <h2 id={labelId} className="text-sm font-medium">
          {t('model-label', 'Default model')}
        </h2>
        <InfoTip
          text={t(
            'model-help',
            'New chats and AI employees start on it. Members can switch in a chat.',
          )}
        />
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <Popover.Trigger
          disabled={save.isPending}
          aria-labelledby={`${labelId} ${valueId}`}
          render={<Button variant="outline" className="w-full justify-between" />}
        >
          <span id={valueId} className="truncate">
            {name}
          </span>
          <IconChevronDown aria-hidden className="size-4 shrink-0" />
        </Popover.Trigger>
        <Popover.Content variant="flush" align="start" className="w-80">
          <Command>
            <Command.Input placeholder={t('model-search', 'Find a model')} />
            <Command.List className="max-h-popup">
              <Command.Empty>
                {catalog.isError
                  ? messageOf(catalog.error)
                  : catalog.isPending
                    ? t('model-loading', 'Loading models…')
                    : t('model-none', 'No model matches.')}
              </Command.Empty>
              <Command.Group>
                <Command.Item value="automatic" onSelect={() => pick(null)}>
                  <span className="min-w-0 flex-1 truncate">{automatic}</span>
                  {!chosen && <IconCheck aria-hidden className="size-4" />}
                </Command.Item>
              </Command.Group>
              <ProviderModelGroups
                entries={catalog.data?.data ?? []}
                current={chosen}
                onPick={(provider, model) => pick({ provider, model })}
              />
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover>
    </section>
  );
};

const CodeModeSwitch = ({ enabled }: { enabled: boolean }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'settings' });
  const { toast } = useToast();
  const client = useQueryClient();
  const id = useId();

  const update = useMutation(
    orpc.assistant.updateSettings.mutationOptions({
      onSuccess: ({ codeMode }) => {
        toast({
          title: codeMode
            ? t('code-mode-on', 'Calculating over many records is on')
            : t('code-mode-off', 'Calculating over many records is off'),
        });
        void client.invalidateQueries({ queryKey: orpc.assistant.settings.key() });
      },
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  return (
    <section className="flex items-center gap-3 rounded-lg border p-4">
      <IconCalculator aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <label htmlFor={id} className="text-sm font-medium">
        {t('code-mode-label', 'Calculate over many records')}
      </label>
      <InfoTip
        text={t(
          'code-mode-help',
          'Writes a short read-only program to total and compare records. Off by default.',
        )}
      />
      <Switch
        id={id}
        className="ml-auto"
        checked={update.variables?.codeMode ?? enabled}
        disabled={update.isPending}
        onCheckedChange={(codeMode) => update.mutate({ codeMode })}
      />
    </section>
  );
};

export const AssistantModelPage = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'settings' });
  const providers = useAssistantProviders();

  const crumb = {
    label: t('model-title', 'Model'),
    to: paths.settings.assistantModel,
    icon: IconSparkles,
  };

  return (
    <OrgSettingsPage crumb={crumb}>
      {(settings) => (
        <div className="mx-auto flex max-w-2xl flex-col gap-4 p-6">
          <QueryState query={providers} isEmpty={({ data }) => !data.length} empty={<NoProvider />}>
            {({ data, locked }) => {
              if (locked) return null;

              const connected = data.map(({ provider }) => provider);

              return (
                <QueryState query={settings}>
                  {({ defaultProvider, defaultModel }) => (
                    <DefaultModelPicker
                      listed={data}
                      chosen={
                        defaultProvider && defaultModel && connected.includes(defaultProvider)
                          ? { provider: defaultProvider, model: defaultModel }
                          : null
                      }
                    />
                  )}
                </QueryState>
              );
            }}
          </QueryState>
          <QueryState query={settings}>
            {({ codeMode }) => <CodeModeSwitch enabled={codeMode} />}
          </QueryState>
        </div>
      )}
    </OrgSettingsPage>
  );
};
