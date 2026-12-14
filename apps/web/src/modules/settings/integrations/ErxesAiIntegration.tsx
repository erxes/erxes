import { IconCreditCard, IconSparkles } from '@tabler/icons-react';
import { buttonVariants } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { DetourLink } from '~/modules/navigation/returnTrip';
import { usePlan } from '~/modules/saas/usePlan';
import type { Integration } from './catalog';
import { IntegrationLayout, OverviewSection, useIntegrationTab } from './IntegrationLayout';

const Overview = ({ integration }: { integration: Integration }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.erxes-ai' });
  const manageUrl = usePlan().data?.manageUrl;
  const active = integration.status.state === 'connected';

  return (
    <div className="space-y-6">
      <OverviewSection title={t('managed-title', 'Built into this workspace')}>
        <p className="rounded-lg border p-4 text-sm">
          {active
            ? t(
                'managed-active',
                'Erxes AI comes with your erxes.io workspace. The assistant and AI employees run on it, with no API key to add.',
              )
            : t('managed-unavailable', 'Erxes AI is not available right now.')}
        </p>
      </OverviewSection>
      <div className="flex flex-wrap gap-2">
        <DetourLink
          to={paths.settings.assistantModel}
          back={integration.name}
          className={buttonVariants({ variant: 'outline' })}
        >
          <IconSparkles />
          {t('model-link', 'Assistant model')}
        </DetourLink>
        {manageUrl && (
          <a
            href={manageUrl}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline' })}
          >
            <IconCreditCard />
            {t('credits-link', 'Billing and credits')}
          </a>
        )}
      </div>
    </div>
  );
};

/** Erxes AI on SaaS: the platform holds its key, so the page explains it instead of a Connect form. */
export const ErxesAiIntegration = ({ integration }: { integration: Integration }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const [tab, setTab] = useIntegrationTab('overview');

  return (
    <IntegrationLayout
      integration={integration}
      tab={tab}
      onTab={setTab}
      tabs={[
        {
          value: 'overview',
          label: t('tab.overview', 'Overview'),
          content: <Overview integration={integration} />,
        },
      ]}
    />
  );
};
