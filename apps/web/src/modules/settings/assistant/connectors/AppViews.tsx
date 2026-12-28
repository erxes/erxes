import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import { Button, Dialog, ScrollArea, Select, useFormat } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ConnectorIcon } from '~/modules/assistant/ConnectorIcon';

export const POPULAR = 'popular';

export const ALL = 'all';

const ONE_LOGO = 'https://assets.withone.ai/connectors/one.svg';

const categoriesOf = (apps: CatalogApp[]) => {
  const counts = new Map<string, number>();

  apps.forEach(({ category }) => {
    if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  });

  return [...counts].toSorted(([a, some], [b, more]) => more - some || a.localeCompare(b));
};

const ViewButton = ({
  selected,
  count,
  onClick,
  children,
}: {
  selected: boolean;
  count?: number;
  onClick: () => void;
  children: ReactNode;
}) => {
  const { number } = useFormat();

  return (
    <Button variant="ghost" selected={selected} className="w-full justify-start" onClick={onClick}>
      <span className="min-w-0 truncate">{children}</span>
      {count !== undefined && (
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
          {number(count)}
        </span>
      )}
    </Button>
  );
};

const useViews = (catalog: CatalogApp[] | undefined) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return {
    lists: [
      { id: POPULAR, name: t('popular', 'Popular'), count: undefined },
      { id: ALL, name: t('all-apps', 'All apps'), count: catalog?.length },
    ],
    categories: categoriesOf(catalog ?? []).map(([category, count]) => ({
      id: category,
      name: t(`category.${category}`, category),
      count,
    })),
  };
};

interface AppViewsProps {
  /** Null while a search looks through every app. */
  view: string | null;
  catalog: CatalogApp[] | undefined;
  onView: (view: string) => void;
}

/** The directory's views on a phone, where the sidebar has no room. */
export const AppViewSelect = ({ view, catalog, onView }: AppViewsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { lists, categories } = useViews(catalog);

  return (
    <div className="px-5 pt-3 sm:hidden">
      <Select value={view ?? ''} onValueChange={onView}>
        <Select.Trigger variant="bordered" aria-label={t('views', 'App lists')}>
          <Select.Value placeholder={t('views', 'App lists')} />
        </Select.Trigger>
        <Select.Content>
          {lists.map(({ id, name }) => (
            <Select.Item key={id} value={id}>
              {name}
            </Select.Item>
          ))}
          {categories.length > 0 && (
            <Select.Group>
              <Select.Label>{t('categories', 'Categories')}</Select.Label>
              {categories.map(({ id, name }) => (
                <Select.Item key={id} value={id}>
                  {name}
                </Select.Item>
              ))}
            </Select.Group>
          )}
        </Select.Content>
      </Select>
    </div>
  );
};

/** The directory's sidebar: the popular apps, all of them, or one category. */
export const AppViews = ({ view, catalog, onView }: AppViewsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { lists, categories } = useViews(catalog);

  const buttons = (views: typeof lists) =>
    views.map(({ id, name, count }) => (
      <ViewButton key={id} selected={view === id} count={count} onClick={() => onView(id)}>
        {name}
      </ViewButton>
    ));

  return (
    <nav
      aria-label={t('views', 'App lists')}
      className="hidden w-60 shrink-0 flex-col border-r bg-sidebar sm:flex"
    >
      <div className="px-5 pt-5 pb-3">
        <Dialog.Title>{t('apps', 'Apps')}</Dialog.Title>
      </div>
      <ScrollArea className="min-h-0 flex-1" fitWidth>
        <div className="flex flex-col gap-0.5 px-2 pb-3">
          {buttons(lists)}
          <p className="px-3 pt-4 pb-1 text-xs text-muted-foreground">
            {t('categories', 'Categories')}
          </p>
          {buttons(categories)}
        </div>
      </ScrollArea>
      <p className="flex items-center gap-1.5 px-5 py-3 text-xs text-muted-foreground">
        <ConnectorIcon iconUrl={ONE_LOGO} size="xs" />
        {t('secured', 'Secured by One')}
      </p>
    </nav>
  );
};
