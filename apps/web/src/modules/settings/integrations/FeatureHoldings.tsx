import type { VaultHolding } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconChevronDown, IconChevronRight, IconLock } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Collapsible, useFormat } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';

const HOLDER_PAGES: Record<VaultHolding['holder'], string> = {
  email: paths.settings.email,
  'file-bucket': paths.settings.fileUpload,
  webhook: paths.settings.webhooks,
  'audit-stream': paths.settings.auditLog,
  'two-step': paths.settings.teamMembers,
  plugin: paths.settings.plugins,
};

const HoldingRow = ({ holding: { holder, plugin, count } }: { holding: VaultHolding }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'vault' });

  const label = {
    email: t('holder.email', 'Organization email password'),
    'file-bucket': t('holder.file-bucket', 'File storage key'),
    webhook: t('holder.webhook', 'Webhook signing keys'),
    'audit-stream': t('holder.audit-stream', 'Audit log stream keys'),
    'two-step': t('holder.two-step', 'Two-step sign-in codes'),
    plugin: t('holder.plugin', 'Plugin secrets'),
  }[holder];

  return (
    <li>
      <Link
        to={HOLDER_PAGES[holder]}
        className="flex items-center gap-3 p-3 text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary"
      >
        <IconLock className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 font-medium">{plugin ? `${label}: ${plugin}` : label}</span>
        <span className="text-xs text-muted-foreground">
          {t('held', '{{count}} kept', { count })}
        </span>
        <IconChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
};

/** The secrets other settings pages keep, each with a link to its page. */
export const FeatureHoldings = ({ defaultOpen }: { defaultOpen: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'vault' });
  const { number } = useFormat();
  const id = useId();
  const holdings = useQuery(orpc.secrets.holdings.queryOptions());

  return (
    <QueryState query={holdings} isEmpty={({ data }) => !data.length}>
      {({ data }) => (
        <section aria-labelledby={id} className="rounded-lg border bg-background">
          <Collapsible defaultOpen={defaultOpen} className="group/held">
            <h2 id={id}>
              <Collapsible.Trigger className="w-full">
                <span className="flex items-center gap-2 rounded-lg p-3 text-sm font-semibold hover:bg-accent">
                  {t('kept-by-features', 'Kept by features')}
                  <Badge variant="muted" size="sm">
                    {number(data.length)}
                  </Badge>
                  <IconChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-data-open/held:rotate-180" />
                </span>
              </Collapsible.Trigger>
            </h2>
            <Collapsible.Panel>
              <ul className="divide-y border-t">
                {data.map((holding) => (
                  <HoldingRow key={`${holding.holder}:${holding.plugin ?? ''}`} holding={holding} />
                ))}
              </ul>
            </Collapsible.Panel>
          </Collapsible>
        </section>
      )}
    </QueryState>
  );
};
