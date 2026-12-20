import type { AgentSettings } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import {
  type Icon,
  IconBrain,
  IconCoins,
  IconInfoCircle,
  IconSparkles,
  IconWorld,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { cn, Form, IconTip, Input, Label, Select, Switch, Textarea, useFormat } from 'erxes-ui';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useOffered } from '~/modules/assistant/providers';
import { usePlan } from '~/modules/saas/usePlan';

const DEFAULT = 'default';

const NO_PORTAL = 'none';

type FieldsProps = { draft: AgentSettings; onChange: (draft: AgentSettings) => void };

/** The organisation's default model, or one model of a provider with a saved key. */
const ModelSelect = ({ draft, onChange }: FieldsProps) => {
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
const PortalSelect = ({ draft, onChange }: FieldsProps) => {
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

export const InfoTip = ({ label }: { label: string }) => (
  <IconTip label={label}>
    <button type="button" aria-label={label} className="text-muted-foreground">
      <IconInfoCircle aria-hidden className="size-4" />
    </button>
  </IconTip>
);

/** Its name and its job, written as a member would brief a new colleague. */
export const BriefFields = ({ draft, face, onChange }: FieldsProps & { face: ReactNode }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const id = useId();
  const team = draft.inTeam;

  return (
    <Form.Section
      title={t('brief-title', 'Brief it')}
      description={t(
        'brief-text',
        'Write it the way you would brief a new colleague: what to check, what to do, what to leave to people.',
      )}
      action={face}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-name`}>{t('its-name', 'Its name')}</Label>
        <Input
          id={`${id}-name`}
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
        <Label htmlFor={`${id}-job`}>{t('its-job', 'What it does')}</Label>
        <Textarea
          id={`${id}-job`}
          value={draft.instructions}
          maxLength={12_000}
          rows={8}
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
    </Form.Section>
  );
};

/** One option on one line: what it is on the left, its control on the right. */
const Option = ({
  icon: OptionIcon,
  label,
  tip,
  children,
}: {
  icon: Icon;
  label: string;
  tip?: string | undefined;
  children: ReactNode;
}) => (
  <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2 text-sm">
    <span className="flex items-center gap-2">
      <OptionIcon aria-hidden className="size-4 text-muted-foreground" />
      {label}
      {tip && <InfoTip label={tip} />}
    </span>
    {children}
  </div>
);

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
    <Option icon={IconCoins} label={t('monthly-tokens', 'Monthly tokens')}>
      <span className="flex items-center gap-3">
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
          className="w-36 text-right"
          placeholder={t('no-limit', 'No limit')}
          value={limit === null ? '' : String(limit)}
          onChange={(event) =>
            onChange({ ...draft, monthlyTokenLimit: limitOf(event.target.value) })
          }
        />
      </span>
    </Option>
  );
};

/**
 * How it runs, one line each: its model, the portal a customer agent serves, the web, its memory
 * and, for a saved AI employee (`used`), its monthly limit.
 */
export const AgentOptions = ({ draft, used, onChange }: FieldsProps & { used: number }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { t: tm } = useTranslation('settings', { keyPrefix: 'mind' });
  const plan = usePlan().data;

  return (
    <div className="divide-y">
      {plan && !plan.aiLocked && (
        <Option
          icon={IconSparkles}
          label={t('model', 'Model')}
          tip={
            plan.saas ? undefined : t('model-tip', 'Runs on the AI keys in Settings › Integrations')
          }
        >
          <div className="w-64 max-w-full">
            <ModelSelect draft={draft} onChange={onChange} />
          </div>
        </Option>
      )}
      {!draft.inTeam && (
        <Option
          icon={IconWorld}
          label={t('portal', 'Portal')}
          tip={t(
            'portal-tip',
            "It sees and makes only the signed-in customer's own orders and bookings",
          )}
        >
          <div className="w-64 max-w-full">
            <PortalSelect draft={draft} onChange={onChange} />
          </div>
        </Option>
      )}
      <Option icon={IconWorld} label={t('web-label', 'Search the web and read pages')}>
        <Switch
          aria-label={t('web-label', 'Search the web and read pages')}
          checked={draft.web}
          onCheckedChange={(web) => onChange({ ...draft, web })}
        />
      </Option>
      <Option
        icon={IconBrain}
        label={tm('agent-memory', 'Remember facts across conversations')}
        tip={tm('agent-memory-tip', 'Customer facts stay with that customer')}
      >
        <Switch
          aria-label={tm('agent-memory', 'Remember facts across conversations')}
          checked={draft.memory}
          onCheckedChange={(memory) => onChange({ ...draft, memory })}
        />
      </Option>
      {draft.inTeam && <TokenLimit draft={draft} used={used} onChange={onChange} />}
    </div>
  );
};
