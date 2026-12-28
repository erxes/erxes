import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconLock } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Input, Select, Switch, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { AgentModelRow } from './AgentModelRow';
import { AgentRoleRow, CustomerAccessRow } from './AgentRightsRow';
import type { SavedAgent } from './savedAgent';
import { SettingRow, SettingValue } from './SettingRow';
import { type SaveAgent, useSaveAgent } from './useSaveAgent';

const NO_PORTAL = 'none';

interface RowProps {
  manages: boolean;
  save: SaveAgent;
}

/** The portal whose customers it serves, if any: a plugin's store, hotel or tour site. */
const PortalRow = ({ save: { shown, pending, change } }: { save: SaveAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const portals = useQuery(orpc.portals.list.queryOptions());
  const list = portals.data?.data ?? [];
  const { portalId } = shown;

  return (
    <SettingRow
      label={t('portal', 'Portal')}
      text={t(
        'portal-tip',
        "It sees and makes only the signed-in customer's own orders and bookings",
      )}
      note={
        portals.isError && (
          <p role="alert" className="text-xs text-destructive-text">
            {messageOf(portals.error)}
          </p>
        )
      }
    >
      <div className="w-full sm:w-72">
        <Select
          value={portalId ?? NO_PORTAL}
          disabled={pending}
          onValueChange={(next) => change({ portalId: next === NO_PORTAL ? null : next })}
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
            {portalId && !list.some((portal) => portal.id === portalId) && (
              <Select.Item value={portalId}>{portalId}</Select.Item>
            )}
          </Select.Content>
        </Select>
      </div>
    </SettingRow>
  );
};

const SwitchRow = ({
  label,
  text,
  setting,
  manages,
  save: { shown, pending, change },
}: RowProps & { label: string; text: string; setting: 'web' | 'memory' }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const on = shown[setting];

  return (
    <SettingRow label={label} text={text}>
      {manages ? (
        <Switch
          aria-label={label}
          checked={on}
          disabled={pending}
          onCheckedChange={(next) => change({ [setting]: next })}
        />
      ) : (
        <SettingValue>{on ? t('status-on', 'On') : t('status-off', 'Off')}</SettingValue>
      )}
    </SettingRow>
  );
};

const limitOf = (text: string) => Number.parseInt(text.replace(/\D/g, ''), 10) || null;

/** What it used this month, against its limit when it has one. */
const TokensRow = ({ manages, save: { shown, pending, change } }: RowProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const format = useFormat();
  const { monthlyTokenLimit: limit, usedThisMonth: used } = shown;
  const label = t('monthly-tokens', 'Monthly tokens');
  const shownLimit = limit === null ? '' : format.number(limit);

  return (
    <SettingRow
      label={label}
      warning={limit !== null && used >= limit}
      text={t('used-this-month', '{{used}} used', { used: format.number(used) })}
      note={
        limit !== null && (
          <div
            aria-hidden
            style={{ '--used': `${Math.min(100, (used / limit) * 100)}%` }}
            className="h-1 overflow-hidden rounded-full bg-muted"
          >
            <div className={`h-full w-(--used) ${used >= limit ? 'bg-warning' : 'bg-primary'}`} />
          </div>
        )
      }
    >
      {manages ? (
        <Input
          key={limit}
          aria-label={label}
          inputMode="numeric"
          className="w-36 text-right"
          placeholder={t('no-limit', 'No limit')}
          disabled={pending}
          defaultValue={shownLimit}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          onBlur={({ currentTarget: input }) => {
            const next = limitOf(input.value);

            if (next === limit) input.value = shownLimit;
            else change({ monthlyTokenLimit: next });
          }}
        />
      ) : (
        <SettingValue>{shownLimit || t('no-limit', 'No limit')}</SettingValue>
      )}
    </SettingRow>
  );
};

/** What it runs on and may do, one line each. A change saves at once; others only read it. */
export const AgentOptions = ({ saved }: { saved: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { t: tm } = useTranslation('settings', { keyPrefix: 'mind' });
  const manages = useCan()('assistant.manage');
  const save = useSaveAgent(saved);
  const row = { manages, save };

  return (
    <div className="space-y-2.5">
      <div className="divide-y rounded-lg border bg-background">
        <AgentModelRow saved={saved} {...row} />
        {saved.inTeam && saved.userId ? (
          <AgentRoleRow userId={saved.userId} />
        ) : manages ? (
          <PortalRow save={save} />
        ) : (
          saved.key && <CustomerAccessRow apiKey={saved.key} />
        )}
        <SwitchRow
          label={t('capability-web', 'Web search')}
          text={t('web-label', 'Search the web and read pages')}
          setting="web"
          {...row}
        />
        <SwitchRow
          label={tm('tab-memory', 'Memory')}
          text={tm('agent-memory', 'Remember facts across conversations')}
          setting="memory"
          {...row}
        />
        {saved.inTeam && <TokensRow {...row} />}
      </div>
      {!manages && (
        <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
          <IconLock aria-hidden className="size-3.5 shrink-0" />
          {t('manage-required', 'Only members who can manage AI settings can change these.')}
        </p>
      )}
    </div>
  );
};
