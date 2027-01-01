import { messageOf } from '@erxes/core-contract/client';
import { IconPlugConnected, IconSearch } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  InputGroup,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
} from 'erxes-ui';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { NoMatches } from '~/components/NoMatches';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { AppConnect } from '../assistant/connectors/AppConnect';
import { CustomMcpButton } from '../assistant/connectors/CustomMcpButton';
import { SignInReturned } from '../assistant/connectors/SignInReturned';
import { useMayOpenIntegrations } from './useMayOpenIntegrations';
import { ConnectedSection, NothingConnected } from './ConnectedSection';
import { FeatureHoldings } from './FeatureHoldings';
import { type View, ViewRail, ViewSelect } from './IntegrationViews';
import { AppCatalog, FoundApps, SuggestedApps } from './OrgApps';
import { ServiceSection } from './ServiceSections';
import { type IntegrationsHub, useIntegrationsHub } from './useIntegrationsHub';
import { useManagesConnectors } from './useOrgConnectors';

const Heading = ({ typed, onSearch }: Pick<IntegrationsHub, 'typed' | 'onSearch'>) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1 basis-60 space-y-1">
        <h1 className="text-lg font-semibold">{t('title', 'Integrations')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('intro', 'Connect apps and services for your organization.')}
        </p>
      </div>
      <InputGroup className="h-8 w-full sm:w-80">
        <InputGroup.Addon>
          <IconSearch className="pointer-events-none" />
        </InputGroup.Addon>
        <InputGroup.Input
          type="search"
          placeholder={t('search-placeholder', 'Search integrations and apps…')}
          aria-label={t('search', 'Search integrations…')}
          value={typed}
          onChange={(event) => onSearch(event.target.value)}
        />
      </InputGroup>
    </div>
  );
};

const LoadFailed = ({ failed }: Pick<IntegrationsHub, 'failed'>) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const [first] = failed;

  if (!first) return null;

  return (
    <div role="alert" className="flex items-center gap-3 rounded-lg border p-3 text-sm">
      <span className="flex-1 text-destructive-text">
        {t('load-failed', 'Could not load the integrations: {{message}}', {
          message: messageOf(first.error),
        })}
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => failed.forEach(({ refetch }) => void refetch())}
      >
        {t('retry', 'Retry')}
      </Button>
    </div>
  );
};

/** What the view and the search leave of the connected, the apps and the services, in that order. */
const useShown = ({ view, search, groups, connected, apps }: IntegrationsHub) => {
  const all = view === 'all';
  const items = all || view === 'connected' ? connected.items : [];
  const offersApps = apps.offered && (all || view === 'apps');

  const services = groups.filter(
    ({ category, services: found }) => found.length > 0 && (all || category === view),
  );

  // Until the apps are counted, their section says how that goes.
  const foundApps = offersApps && (!apps.found || apps.found.length > 0);

  return {
    items,
    offersApps,
    services,
    noMatch: search !== '' && !items.length && !services.length && !foundApps,
  };
};

const Shown = ({ hub, onView }: { hub: IntegrationsHub; onView: (view: View) => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const can = useCan();
  const { view, search, connected, apps, flow, failed } = hub;
  const { items, offersApps, services, noMatch } = useShown(hub);
  const Suggested = search ? FoundApps : SuggestedApps;
  const isConnected = view === 'connected';
  const holds = !search && can('integrations.manage') && (view === 'all' || isConnected);

  return (
    <>
      {items.length > 0 && <ConnectedSection items={items} flow={flow} />}
      {isConnected && !connected.total && !failed.length && (
        <NothingConnected onBrowse={() => onView('all')} />
      )}
      {offersApps &&
        (view === 'apps' ? (
          <AppCatalog apps={apps} search={search} onClearSearch={() => hub.onSearch('')} />
        ) : (
          <Suggested apps={apps} onBrowse={() => onView('apps')} />
        ))}
      {services.map((group) => (
        <ServiceSection key={group.category} group={group} />
      ))}
      {noMatch && (
        <NoMatches
          title={t('no-match', 'No integrations match')}
          description={t('no-match-description', 'Try another word or category.')}
        />
      )}
      {holds && <FeatureHoldings key={view} defaultOpen={isConnected} />}
    </>
  );
};

const Integrations = () => {
  const top = useRef<HTMLDivElement>(null);
  const hub = useIntegrationsHub();

  const onView = (view: View) => {
    hub.onView(view);
    top.current?.scrollIntoView();
  };

  const views = {
    view: hub.view,
    connected: hub.connected.items.length,
    apps: hub.apps.offered ? hub.apps.found?.length : null,
    groups: hub.groups,
    onView,
  };

  return (
    <div ref={top} className="mx-auto max-w-6xl space-y-6 p-6">
      <Heading typed={hub.typed} onSearch={hub.onSearch} />
      <LoadFailed failed={hub.failed} />
      <SignInReturned servers={hub.servers} />
      {hub.loading ? (
        <Spinner area="lg" />
      ) : (
        <div className="@container">
          <div className="flex flex-col gap-6 @4xl:flex-row @4xl:items-start">
            <ViewRail {...views} />
            <ViewSelect {...views} />
            <div className="@container min-w-0 flex-1">
              <div className="space-y-8">
                <Shown hub={hub} onView={onView} />
              </div>
            </div>
          </div>
        </div>
      )}
      <AppConnect flow={hub.flow} />
    </div>
  );
};

/** Settings › Integrations: what the organisation has connected, and all it can connect. */
export const IntegrationsSettingsPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const managesConnectors = useManagesConnectors();

  if (!useMayOpenIntegrations()) return <Navigate to={paths.settings.root} replace />;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('title', 'Integrations'),
                to: paths.settings.integrations,
                icon: IconPlugConnected,
              },
            ]}
          />
        </PageHeader.Start>
        {managesConnectors && (
          <PageHeader.End>
            <CustomMcpButton scope="org" returnTo={paths.settings.integrations} />
          </PageHeader.End>
        )}
      </PageHeader>
      <ScrollArea className="flex-1" fitWidth>
        <Integrations />
      </ScrollArea>
    </PageContainer>
  );
};
