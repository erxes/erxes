import { IconArrowRight } from '@tabler/icons-react';
import { Badge, Button, useFormat } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { AppTiles, suggestedApps } from '../assistant/connectors/AppTile';
import { ALL, appsOf, AppViewBar, POPULAR } from '../assistant/connectors/AppViews';
import { ListSection } from '../components/ListSection';
import type { OrgApps } from './useOrgConnectors';

/** How many matching apps a search over everything shows before it offers the rest. */
const MATCHES = 12;

const AppsSection = ({
  count,
  action,
  children,
}: {
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <ListSection
      title={t('apps', 'Apps')}
      count={count}
      description={t(
        'org-apps-help',
        'Shared with every member’s assistant and AI employees. Use a company account.',
      )}
      action={action}
    >
      {children}
    </ListSection>
  );
};

interface AppsProps {
  apps: OrgApps;
  onBrowse: () => void;
}

/** A few apps to connect at once, and the way to all of them. */
export const SuggestedApps = ({ apps, onBrowse }: AppsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { number } = useFormat();

  return (
    <AppsSection
      action={
        <Button variant="outline" onClick={onBrowse}>
          {t('browse', 'Browse all apps')}
          {apps.all && (
            <Badge variant="muted" size="sm">
              {number(apps.all.length)}
            </Badge>
          )}
        </Button>
      }
    >
      <AppTiles apps={suggestedApps(apps.popular, apps.picking.connected)} {...apps.picking} />
    </AppsSection>
  );
};

/** The apps a search over everything finds: the first few, and the way to the rest. */
export const FoundApps = ({ apps, onBrowse }: AppsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const found = apps.found ?? [];

  if (apps.found && !found.length) return null;

  return (
    <AppsSection count={apps.found?.length}>
      <QueryState query={apps.catalog}>
        {() => <AppTiles apps={found.slice(0, MATCHES)} {...apps.picking} />}
      </QueryState>
      {found.length > MATCHES && (
        <Button variant="outline" onClick={onBrowse}>
          {t('show-matching', 'Show all {{count}} matching apps', { count: found.length })}
          <IconArrowRight />
        </Button>
      )}
    </AppsSection>
  );
};

/** Every app the organisation can connect, by popularity, category or the page's search. */
export const AppCatalog = ({
  apps,
  search,
  onClearSearch,
}: {
  apps: OrgApps;
  search: string;
  onClearSearch: () => void;
}) => {
  const [view, setView] = useState(ALL);
  const found = apps.found ?? [];
  const inView = view === POPULAR ? apps.popular : appsOf(found, view);
  const shown = search ? found : inView;

  return (
    <AppsSection count={apps.found && shown.length}>
      <AppViewBar
        view={search ? null : view}
        catalog={apps.all}
        onView={(next) => {
          setView(next);
          onClearSearch();
        }}
      />
      <QueryState query={apps.catalog}>
        {() => <AppTiles apps={shown} {...apps.picking} />}
      </QueryState>
    </AppsSection>
  );
};
