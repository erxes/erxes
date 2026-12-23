import type { AgentSettings } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconCoins, IconInfoCircle } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { cn, Form, IconTip, Input, Label, Select, Textarea, useFormat } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { useOffered } from '~/modules/assistant/providers';
import { usePlan } from '~/modules/saas/usePlan';
import { AgentSwitches } from './AgentSwitches';

const DEFAULT = 'default';

const NO_PORTAL = 'none';

/** The organisation's default model, or one model of a provider with a saved key. */
const ModelSelect = ({
  draft,
  onChange,
}: {
  draft: AgentSettings;
  onChange: (draft: AgentSettings) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const catalog = useQuery(orpc.assistant.models.queryOptions());
  const offered = useOffered();

  const options = (catalog.data?.data ?? []).flatMap(({ provider, label, models }) =>
    models.map((model) => ({
      value: `${provider}/${model.id}`,
      provider,
      model: model.id,
      label: `${label} · ${model.name ?? model.id}`,
    })),
  );

  const value =
    draft.provider && draft.model && offered(draft.provider)
      ? `${draft.provider}/${draft.model}`
      : DEFAULT;

  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const option = options.find((candidate) => candidate.value === next);

        onChange({ ...draft, provider: option?.provider ?? null, model: option?.model ?? null });
      }}
    >
      <Select.Trigger aria-label={t('model', 'Model')}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value={DEFAULT}>
          {t('model-default', "The organization's default")}
        </Select.Item>
        {options.map((option) => (
          <Select.Item key={option.value} value={option.value}>
            {option.label}
          </Select.Item>
        ))}
        {value !== DEFAULT && !options.some((option) => option.value === value) && (
          <Select.Item value={value}>{draft.model}</Select.Item>
        )}
      </Select.Content>
    </Select>
  );
};

/** No portal, or the portal whose customers it serves: a plugin's store, hotel or tour site. */
const PortalSelect = ({
  draft,
  onChange,
}: {
  draft: AgentSettings;
  onChange: (draft: AgentSettings) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const portals = useQuery(orpc.portals.list.queryOptions());
  const list = portals.data?.data ?? [];

  return (
    <Select
      value={draft.portalId ?? NO_PORTAL}
      onValueChange={(next) => onChange({ ...draft, portalId: next === NO_PORTAL ? null : next })}
    >
      <Select.Trigger aria-label={t('portal', 'Portal')}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value={NO_PORTAL}>{t('portal-none', 'No portal')}</Select.Item>
        {list.map((portal) => (
          <Select.Item key={portal.id} value={portal.id}>
            {portal.name}
          </Select.Item>
        ))}
        {draft.portalId && !list.some((portal) => portal.id === draft.portalId) && (
          <Select.Item value={draft.portalId}>{draft.portalId}</Select.Item>
        )}
      </Select.Content>
    </Select>
  );
};

export type AgentMode = 'team' | 'customers';

export const modeOf = (draft: Pick<AgentSettings, 'inTeam'>): AgentMode =>
  draft.inTeam ? 'team' : 'customers';

export const InfoTip = ({ label }: { label: string }) => (
  <IconTip label={label}>
    <button type="button" aria-label={label} className="text-muted-foreground">
      <IconInfoCircle aria-hidden className="size-4" />
    </button>
  </IconTip>
);

type FieldsProps = { draft: AgentSettings; onChange: (draft: AgentSettings) => void };

export const WordsFields = ({ draft, rows = 7, onChange }: FieldsProps & { rows?: number }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const team = draft.inTeam;
  const name = useId();
  const instructions = useId();

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={name}>{t('name', 'Name')}</Label>
        <Input
          id={name}
          value={draft.name}
          maxLength={100}
          placeholder={
            team
              ? t('name-placeholder-team', 'Accountant')
              : t('name-placeholder', 'Shop assistant')
          }
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={instructions}>{t('instructions', 'Instructions')}</Label>
        <Textarea
          id={instructions}
          value={draft.instructions}
          maxLength={12_000}
          rows={rows}
          placeholder={
            team
              ? t(
                  'instructions-placeholder-team',
                  'Each morning, check unpaid invoices and remind the owner of each one.',
                )
              : t(
                  'instructions-placeholder',
                  'Answer questions about our products in short messages. Never invent prices.',
                )
          }
          onChange={(event) => onChange({ ...draft, instructions: event.target.value })}
        />
      </div>
    </>
  );
};

const limitOf = (text: string) => {
  const value = Number.parseInt(text.replace(/\D/g, ''), 10);

  return Number.isFinite(value) && value > 0 ? value : null;
};

const TokenLimit = ({ draft, used, onChange }: FieldsProps & { used: number }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const format = useFormat();
  const limit = draft.monthlyTokenLimit;
  const over = limit !== null && used >= limit;

  return (
    <label className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
      <span className="flex items-center gap-2">
        <IconCoins className="size-4 text-muted-foreground" />
        {t('monthly-tokens', 'Monthly tokens')}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          className={cn(
            'text-xs tabular-nums',
            over ? 'text-destructive-text' : 'text-muted-foreground',
          )}
        >
          {t('used-this-month', '{{used}} used', { used: format.number(used) })}
        </span>
        <Input
          aria-label={t('monthly-tokens', 'Monthly tokens')}
          inputMode="numeric"
          className="w-28 text-right"
          placeholder={t('no-limit', 'No limit')}
          value={limit === null ? '' : String(limit)}
          onChange={(event) =>
            onChange({ ...draft, monthlyTokenLimit: limitOf(event.target.value) })
          }
        />
      </span>
    </label>
  );
};

export const AgentExtraFields = ({ draft, onChange }: FieldsProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const plan = usePlan();

  return (
    <>
      <QueryState query={plan} loading={false} className="items-start p-0">
        {({ aiLocked, saas }) =>
          aiLocked ? null : (
            <Form.Section
              title={t('model', 'Model')}
              action={
                saas ? undefined : (
                  <InfoTip
                    label={t('model-tip', 'Runs on the AI keys in Settings › Integrations')}
                  />
                )
              }
            >
              <ModelSelect draft={draft} onChange={onChange} />
            </Form.Section>
          )
        }
      </QueryState>
      {!draft.inTeam && (
        <Form.Section
          title={t('portal', 'Portal')}
          action={
            <InfoTip
              label={t(
                'portal-tip',
                "It sees and makes only the signed-in customer's own orders and bookings",
              )}
            />
          }
        >
          <PortalSelect draft={draft} onChange={onChange} />
        </Form.Section>
      )}
      <AgentSwitches draft={draft} onChange={onChange} />
    </>
  );
};

export const AgentFields = ({ draft, used, onChange }: FieldsProps & { used?: number }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <div className="space-y-4">
      <WordsFields draft={draft} onChange={onChange} />
      <AgentExtraFields draft={draft} onChange={onChange} />
      {draft.inTeam && used !== undefined && (
        <Form.Section title={t('usage', 'Usage')}>
          <TokenLimit draft={draft} used={used} onChange={onChange} />
        </Form.Section>
      )}
    </div>
  );
};
