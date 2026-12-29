import {
  type Icon,
  IconApps,
  IconBrain,
  IconBuildingBank,
  IconBuildingCommunity,
  IconCashRegister,
  IconChecklist,
  IconCode,
  IconCreditCard,
  IconLayoutGrid,
  IconLogin2,
  IconMail,
  IconMessageCircle,
  IconPlugConnected,
  IconReportMoney,
  IconShare3,
  IconSparkles,
} from '@tabler/icons-react';
import { Select, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ViewButton } from '../components/ViewButton';
import type { Category } from './catalog';
import type { ServiceGroup } from './ServiceSections';

/** What the page shows: everything, what is connected, the apps, or one category of services. */
export type View = 'all' | 'connected' | 'apps' | Category;

const CATEGORY_ICONS: Record<Category, Icon> = {
  payments: IconCreditCard,
  card_terminals: IconCashRegister,
  banks: IconBuildingBank,
  sign_in: IconLogin2,
  social: IconShare3,
  messaging: IconMessageCircle,
  email: IconMail,
  government: IconBuildingCommunity,
  accounting: IconReportMoney,
  developer: IconCode,
  productivity: IconChecklist,
  ai: IconSparkles,
  decision: IconBrain,
};

interface Option {
  view: View;
  label: string;
  icon: Icon;
  count?: number;
}

interface ViewsProps {
  view: View;
  /** How many the search finds in each. */
  connected: number;
  /** Null for a member who can't share apps; undefined until they are counted. */
  apps: number | null | undefined;
  groups: ServiceGroup[];
  onView: (view: View) => void;
}

const useOptions = ({ view, connected, apps, groups }: ViewsProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const { t: assistantT } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const lists: Option[] = [
    { view: 'all', label: t('all', 'All'), icon: IconLayoutGrid },
    {
      view: 'connected',
      label: t('view.connected', 'Connected'),
      icon: IconPlugConnected,
      count: connected,
    },
  ];

  if (apps !== null) {
    lists.push({ view: 'apps', label: assistantT('apps', 'Apps'), icon: IconApps, count: apps });
  }

  const services = groups
    .filter(({ category, services: found }) => category === view || found.length > 0)
    .map(({ category, title, services: found }): Option => ({
      view: category,
      label: title,
      icon: CATEGORY_ICONS[category],
      count: found.length,
    }));

  return { lists, services };
};

/** The views beside the page, while it is wide enough. */
export const ViewRail = (props: ViewsProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const { lists, services } = useOptions(props);

  const buttons = (options: Option[]) =>
    options.map(({ view, label, icon, count }) => (
      <ViewButton
        key={view}
        icon={icon}
        selected={view === props.view}
        count={count}
        onClick={() => props.onView(view)}
      >
        {label}
      </ViewButton>
    ));

  return (
    <nav
      aria-label={t('views', 'Integration lists')}
      className="sticky top-6 hidden w-64 shrink-0 flex-col gap-0.5 @4xl:flex"
    >
      {buttons(lists)}
      {services.length > 0 && (
        <p className="px-3 pt-4 pb-1 text-xs text-muted-foreground">{t('services', 'Services')}</p>
      )}
      {buttons(services)}
    </nav>
  );
};

/** The views over the page, where the rail has no room. */
export const ViewSelect = (props: ViewsProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations' });
  const { number } = useFormat();
  const { lists, services } = useOptions(props);

  const items = (options: Option[]) =>
    options.map(({ view, label, icon: OptionIcon, count }) => (
      <Select.Item key={view} value={view}>
        <span className="flex items-center gap-2">
          <OptionIcon aria-hidden className="size-4 text-muted-foreground" />
          {label}
          {count !== undefined && (
            <span className="text-xs text-muted-foreground tabular-nums">{number(count)}</span>
          )}
        </span>
      </Select.Item>
    ));

  return (
    <div className="@4xl:hidden">
      <Select value={props.view} onValueChange={props.onView}>
        <Select.Trigger
          variant="bordered"
          className="h-8 w-full @lg:w-72"
          aria-label={t('views', 'Integration lists')}
        >
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {items(lists)}
          {services.length > 0 && (
            <Select.Group>
              <Select.Label>{t('services', 'Services')}</Select.Label>
              {items(services)}
            </Select.Group>
          )}
        </Select.Content>
      </Select>
    </div>
  );
};
