import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { countryNames } from '~/lib/region';
import { useSession } from '~/modules/auth/session';
import { ListSection } from '../components/ListSection';
import {
  CATEGORIES,
  categoriesOf,
  type Category,
  type Integration,
  servesCountry,
  textMatcher,
  useIntegrations,
} from './catalog';
import {
  IntegrationMark,
  IntegrationStatusBadge,
  useIntegrationText,
} from './IntegrationStatusBadge';

const useCategoryLabel = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.category' });

  return (category: Category) =>
    ({
      payments: t('payments', 'Payment gateways'),
      card_terminals: t('card_terminals', 'Card terminals'),
      banks: t('banks', 'Banks'),
      sign_in: t('sign_in', 'Customer sign-in'),
      social: t('social', 'Social media'),
      messaging: t('messaging', 'Messaging'),
      email: t('email', 'Mail service'),
      government: t('government', 'Government'),
      accounting: t('accounting', 'Accounting and ERP'),
      developer: t('developer', 'Developer tools'),
      productivity: t('productivity', 'Productivity'),
      ai: t('ai', 'AI Provider'),
      decision: t('decision', 'Decision model'),
    })[category];
};

const IntegrationTile = ({
  integration,
  foreign,
}: {
  integration: Integration;
  /** Not set up and made for other countries: say where it works. */
  foreign: boolean;
}) => {
  const { t, i18n } = useTranslation('settings', { keyPrefix: 'integrations' });
  const { name, summary } = useIntegrationText()(integration);
  const { status } = integration;

  return (
    <li>
      <Link
        to={paths.settings.integration(integration.slug)}
        className="flex h-full gap-3 rounded-lg border bg-background p-4 transition-colors hover:border-primary/40 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <IntegrationMark integration={integration} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-start gap-2">
            <span className="min-w-0 flex-1 text-sm font-medium">{name}</span>
            {/* Only what is connected carries a state; the rest are simply available. */}
            <IntegrationStatusBadge status={status.state === 'not-set-up' ? null : status} />
          </span>
          <span className="line-clamp-2 text-xs text-muted-foreground">{summary}</span>
          {foreign && (
            <span className="mt-auto pt-1 text-xs text-muted-foreground">
              {t('made-for', 'Made for {{countries}}', {
                countries: countryNames([...integration.countries], i18n.language),
              })}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
};

/** Where a tile goes in its category: connected, then local, then made for other regions. */
const RANKS = ['connected', 'local', 'elsewhere'] as const;

interface Placed {
  integration: Integration;
  rank: (typeof RANKS)[number];
}

const isIn = (category: Category) => (integration: Integration) =>
  categoriesOf(integration).includes(category);

/**
 * The organisation's services by category, in the categories' order: `services` are the ones the
 * search finds. A category no integration is in is left out.
 */
export const useServiceGroups = (search: string) => {
  const { country } = useSession().organization;
  const categoryLabel = useCategoryLabel();
  const textOf = useIntegrationText();
  const { integrations, listed } = useIntegrations();
  const matches = textMatcher(search);

  const rankOf = (integration: Integration): Placed['rank'] => {
    if (integration.status.state !== 'not-set-up') return 'connected';

    return !country || servesCountry(integration, country) ? 'local' : 'elsewhere';
  };

  const found = integrations
    .filter((integration) => {
      const { name, summary } = textOf(integration);

      return matches(name, summary, ...categoriesOf(integration).map(categoryLabel));
    })
    .map((integration): Placed => ({ integration, rank: rankOf(integration) }))
    .toSorted((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank));

  const groups = CATEGORIES.filter((category) => integrations.some(isIn(category))).map(
    (category) => ({
      category,
      title: categoryLabel(category),
      services: found.filter(({ integration }) => isIn(category)(integration)),
    }),
  );

  return { listed, groups };
};

export type ServiceGroup = ReturnType<typeof useServiceGroups>['groups'][number];

/** One category's services, each a tile that opens its page. */
export const ServiceSection = ({ group: { title, services } }: { group: ServiceGroup }) => (
  <ListSection title={title} count={services.length}>
    <ul className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @3xl:grid-cols-3">
      {services.map(({ integration, rank }) => (
        <IntegrationTile
          key={integration.slug}
          integration={integration}
          foreign={rank === 'elsewhere'}
        />
      ))}
    </ul>
  </ListSection>
);
