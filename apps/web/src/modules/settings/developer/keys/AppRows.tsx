import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { Switch } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PluginIntegrationLogo } from '~/modules/settings/integrations/PluginIntegrationLogo';
import { isLimited } from './keyDraft';
import type { DraftProps } from './keyParts';

const useKeyApps = (enabled: boolean) => {
  const listed = useQuery(orpc.integrations.list.queryOptions({ enabled }));
  const connections = useQuery(orpc.integrations.connections.queryOptions({ input: {}, enabled }));

  const org = new Set(
    (connections.data?.data ?? [])
      .filter((connection) => connection.ownerId === null && connection.status === 'active')
      .map((connection) => connection.key),
  );

  return (listed.data?.data ?? []).filter(
    (integration) =>
      integration.keyed && integration.actions.length > 0 && org.has(integration.key),
  );
};

export const AppRows = ({ draft, onChange }: DraftProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const apps = useKeyApps(draft.kind === 'regular');

  if (draft.kind !== 'regular' || !apps.length) return null;

  const toggle = (key: string, on: boolean) =>
    onChange({
      ...draft,
      integrations: on
        ? [...new Set([...draft.integrations, key])]
        : draft.integrations.filter((name) => name !== key),
    });

  return (
    <div className="pb-1">
      <p className="pt-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {t('apps-title', 'Apps')}
      </p>
      <div className="divide-y">
        {apps.map((app) => {
          const on = draft.integrations.includes(app.key);

          return (
            <label key={app.key} className="flex items-center gap-3 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-background">
                <PluginIntegrationLogo
                  integrationKey={app.key}
                  name={app.name}
                  className="size-5"
                />
              </span>
              <span className="min-w-0 flex-1 text-sm font-medium">{app.name}</span>
              <Switch
                checked={on}
                disabled={isLimited(draft)}
                onCheckedChange={(next) => toggle(app.key, next)}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
};
