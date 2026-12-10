import {
  IconChevronRight,
  IconInfoCircle,
  IconPlugConnected,
  IconSparkles,
} from '@tabler/icons-react';
import { Button, IconTip, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useIsMutating } from '@tanstack/react-query';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useManagedAi, useOffered } from '~/modules/assistant/providers';
import type { Integration } from '~/modules/settings/integrations/catalog';
import { useIntegrationText } from '~/modules/settings/integrations/IntegrationStatusBadge';
import { KeysFields, useKeysForm } from '~/modules/settings/vault/KeysForm';
import { useKeyedIntegrations } from '~/modules/settings/vault/useVault';
import { usePlan } from '~/modules/saas/usePlan';
import { ONBOARDING_NS } from '../i18n';
import { OptionCards } from '~/components/OptionCards';
import { LookupFailed } from './LookupFailed';

const ProviderKeys = ({ integration }: { integration: Integration }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  const form = useKeysForm(integration, {
    scope: 'org',
    onConnected: () => undefined,
    onError: () => undefined,
  });

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();

        if (form.complete && !form.saving) form.submit();
      }}
    >
      <LookupFailed queries={[form.lookup]} />
      <KeysFields form={form} keysOnly />
      {form.error && (
        <p role="alert" className="text-xs text-destructive-text">
          {messageOf(form.error)}
        </p>
      )}
      <Button type="submit" size="sm" className="self-end" disabled={!form.complete || form.saving}>
        {form.saving ? <Spinner size="sm" /> : <IconPlugConnected />}
        {t('ai-connect-submit')}
      </Button>
    </form>
  );
};

export const ConnectAiCard = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const text = useIntegrationText();
  const offered = useOffered();
  const managed = useManagedAi();
  const plan = usePlan();
  const connecting = useIsMutating({ mutationKey: orpc.integrations.connect.mutationKey() }) > 0;
  const { integrations, listed } = useKeyedIntegrations();
  const [picked, setPicked] = useState<string | null>(null);

  const providers = integrations.filter(
    (integration) =>
      integration.category === 'ai' && !integration.oauth && offered(integration.key),
  );

  const integration = providers.find(({ key }) => key === picked) ?? providers[0];

  if (!plan.data || managed) return null;

  if (listed.isError) return <LookupFailed queries={[listed]} />;

  if (!integration) return null;

  return (
    <div className="relative">
      <details className="group rounded-2xl border bg-background">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
          <IconSparkles className="size-4 text-muted-foreground" />
          <span>{t('ai-connect')}</span>
          <IconChevronRight className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-90" />
        </summary>
        <div className="flex flex-col gap-3 px-4 pb-4">
          <OptionCards
            look="chip"
            label={t('ai-connect')}
            options={providers.map((item) => ({ key: item.key, label: text(item).name }))}
            selected={[integration.key]}
            disabled={connecting}
            onPick={setPicked}
          />
          <ProviderKeys key={integration.key} integration={integration} />
        </div>
      </details>
      <IconTip label={t('ai-connect-tip')}>
        <button
          type="button"
          aria-label={t('ai-connect-tip')}
          className="absolute top-3 right-10 rounded-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <IconInfoCircle className="size-4" />
        </button>
      </IconTip>
    </div>
  );
};
