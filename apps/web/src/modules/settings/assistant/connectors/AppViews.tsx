import type { CatalogApp } from '@erxes/core-contract/mcpApps';
import { Button, Dialog, ScrollArea, useFormat } from 'erxes-ui';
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

/** The directory's sidebar: the popular apps, all of them, or one category. */
export const AppViews = ({
  view,
  catalog,
  onView,
}: {
  view: string | null;
  catalog: CatalogApp[] | undefined;
  onView: (view: string) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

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
          <ViewButton selected={view === POPULAR} onClick={() => onView(POPULAR)}>
            {t('popular', 'Popular')}
          </ViewButton>
          <ViewButton selected={view === ALL} count={catalog?.length} onClick={() => onView(ALL)}>
            {t('all-apps', 'All apps')}
          </ViewButton>
          <p className="px-3 pt-4 pb-1 text-xs text-muted-foreground">
            {t('categories', 'Categories')}
          </p>
          {categoriesOf(catalog ?? []).map(([category, count]) => (
            <ViewButton
              key={category}
              selected={view === category}
              count={count}
              onClick={() => onView(category)}
            >
              {t(`category.${category}`, category)}
            </ViewButton>
          ))}
        </div>
      </ScrollArea>
      <p className="flex items-center gap-1.5 px-5 py-3 text-xs text-muted-foreground">
        <ConnectorIcon iconUrl={ONE_LOGO} size="xs" />
        {t('secured', 'Secured by One')}
      </p>
    </nav>
  );
};
