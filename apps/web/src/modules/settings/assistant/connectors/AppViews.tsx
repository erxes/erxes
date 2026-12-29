import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import { Dialog, ScrollArea, Select, ToggleGroup, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ViewButton } from '../../components/ViewButton';

export const POPULAR = 'popular';

export const ALL = 'all';

/** The apps of one view: all of them, or a category's. */
export const appsOf = (catalog: CatalogApp[], view: string) =>
  view === ALL ? catalog : catalog.filter(({ category }) => category === view);

const categoriesOf = (apps: CatalogApp[]) => {
  const counts = new Map<string, number>();

  apps.forEach(({ category }) => {
    if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  });

  return [...counts].toSorted(([a, some], [b, more]) => more - some || a.localeCompare(b));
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

const ViewItems = ({ views }: { views: { id: string; name: string }[] }) =>
  views.map(({ id, name }) => (
    <Select.Item key={id} value={id}>
      {name}
    </Select.Item>
  ));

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
          <ViewItems views={lists} />
          {categories.length > 0 && (
            <Select.Group>
              <Select.Label>{t('categories', 'Categories')}</Select.Label>
              <ViewItems views={categories} />
            </Select.Group>
          )}
        </Select.Content>
      </Select>
    </div>
  );
};

/** The views in one line over a page's apps: the lists as chips, the categories in a dropdown. */
export const AppViewBar = ({ view, catalog, onView }: AppViewsProps) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { number } = useFormat();
  const { lists, categories } = useViews(catalog);
  const isCategory = categories.some(({ id }) => id === view);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        variant="chip"
        aria-label={t('views', 'App lists')}
        value={view ? [view] : []}
        onValueChange={([next]) => next && onView(next)}
      >
        {lists.map(({ id, name, count }) => (
          <ToggleGroup.Item key={id} value={id}>
            {name}
            {count !== undefined && (
              <span className="-ml-0.5 text-xs font-medium tabular-nums">{number(count)}</span>
            )}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
      <Select value={isCategory && view ? view : ''} onValueChange={onView}>
        <Select.Trigger
          variant="bordered"
          className="w-56"
          aria-label={t('categories', 'Categories')}
        >
          <Select.Value placeholder={t('categories', 'Categories')} />
        </Select.Trigger>
        <Select.Content>
          <ViewItems views={categories} />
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
    </nav>
  );
};
