import type { IntegrationScope } from '@erxes/core-contract';
import { type CatalogApp, matchingApps } from '@erxes/core-contract/mcpApps';
import { IconSearch, IconX } from '@tabler/icons-react';
import { Button, Dialog, InputGroup, Kbd, ScrollArea } from 'erxes-ui';
import { type KeyboardEvent, type ReactNode, type RefObject, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { AppTile } from './AppTile';
import { ALL, AppViews, AppViewSelect, POPULAR } from './AppViews';
import { useAppCatalog } from './useConnectors';

/** Arrow keys walk the grid, up from its first row returns to the search, and typing searches on. */
const useGridKeys = () => {
  const search = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent) => {
    const tiles = [...(grid.current?.querySelectorAll('button') ?? [])];
    const at = tiles.findIndex((tile) => tile === document.activeElement);

    if (at < 0) {
      if (event.key !== 'ArrowDown' || event.target !== search.current) return;

      event.preventDefault();
      tiles[0]?.focus();

      return;
    }

    const wrap = tiles.findIndex((tile) => tile.offsetTop !== tiles[0]?.offsetTop);
    const columns = wrap < 0 ? tiles.length : wrap;

    const step = new Map([
      ['ArrowRight', 1],
      ['ArrowLeft', -1],
      ['ArrowDown', columns],
      ['ArrowUp', -columns],
    ]).get(event.key);

    if (step !== undefined) {
      event.preventDefault();

      const next = at + step;

      if (next < 0) search.current?.focus();
      else (tiles[next] ?? tiles.at(-1))?.focus();
    } else if (/^\S$/u.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      search.current?.focus();
    }
  };

  return { search, grid, onKeyDown };
};

const SearchBar = ({
  ref,
  query,
  onQuery,
  onEnter,
}: {
  ref: RefObject<HTMLInputElement | null>;
  query: string;
  onQuery: (query: string) => void;
  onEnter: () => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <div className="flex items-center gap-2 border-b p-3">
      <InputGroup>
        <InputGroup.Addon>
          <IconSearch />
        </InputGroup.Addon>
        <InputGroup.Input
          ref={ref}
          type="search"
          aria-label={t('search-apps', 'Search apps…')}
          placeholder={t('search-apps', 'Search apps…')}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) onEnter();
          }}
        />
      </InputGroup>
      <Dialog.Close
        aria-label={t('close', 'Close')}
        render={<Button variant="ghost" size="icon" />}
      >
        <IconX />
      </Dialog.Close>
    </div>
  );
};

const Hint = ({ keys, children }: { keys: string; children: ReactNode }) => (
  <span className="flex items-center gap-1.5 text-foreground">
    <Kbd variant="foreground">{keys}</Kbd>
    <span className="text-muted-foreground">{children}</span>
  </span>
);

const KeyHints = () => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  return (
    <div className="hidden justify-end gap-4 border-t px-5 py-2.5 text-xs sm:flex">
      <Hint keys="↑↓">{t('keys-move', 'navigate')}</Hint>
      <Hint keys="↵">{t('keys-connect', 'connect')}</Hint>
      <Hint keys="esc">{t('keys-close', 'close')}</Hint>
    </div>
  );
};

interface Picking {
  connected: string[];
  connecting: boolean;
  onConnect: (slug: string) => void;
}

const AppGrid = ({
  ref,
  apps,
  query,
  connected,
  connecting,
  onConnect,
}: Picking & { ref: RefObject<HTMLDivElement | null>; apps: CatalogApp[]; query: string }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  if (!apps.length) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        {t('no-match', 'No app matches “{{query}}”', { query })}
      </p>
    );
  }

  return (
    <div ref={ref} className="grid grid-cols-2 gap-1 md:grid-cols-3 lg:grid-cols-4">
      {apps.map((app, index) => (
        <AppTile
          key={app.slug}
          app={app}
          variant={query && index === 0 ? 'secondary' : 'ghost'}
          connected={connected.includes(app.slug)}
          disabled={connecting}
          tabIndex={index ? -1 : 0}
          onClick={() => onConnect(app.slug)}
        />
      ))}
    </div>
  );
};

/** Every app erxes can connect, by popularity, category or name. Picking one starts its sign-in. */
export const AppDirectory = ({
  scope,
  popular,
  onClose,
  ...picking
}: Picking & { scope: IntegrationScope; popular: CatalogApp[]; onClose: () => void }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const catalog = useAppCatalog();
  const [view, setView] = useState(POPULAR);
  const [typed, setTyped] = useState('');
  const { search, grid, onKeyDown } = useGridKeys();
  const query = typed.trim();

  const appsIn = (all: CatalogApp[]) => {
    if (query) return matchingApps(all, query);

    return view === ALL ? all : all.filter(({ category }) => category === view);
  };

  const shown = { ref: grid, query, ...picking };

  const views = {
    view: query ? null : view,
    catalog: catalog.data?.data,
    onView: (next: string) => {
      setView(next);
      setTyped('');
    },
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Content variant="flush" size="wide" initialFocus={search} onKeyDown={onKeyDown}>
        <div className="flex min-h-0">
          <AppViews {...views} />
          <div className="flex min-w-0 flex-1 flex-col">
            <SearchBar
              ref={search}
              query={typed}
              onQuery={setTyped}
              onEnter={() => query && grid.current?.querySelector('button')?.click()}
            />
            <AppViewSelect {...views} />
            <div className="px-5 pt-3">
              <Dialog.Description>
                {scope === 'org'
                  ? t(
                      'org-account',
                      'They act through the account you sign in with: use a company account and pick your organization, not Personal.',
                    )
                  : t('add-help', 'Only your assistant can use it.')}
              </Dialog.Description>
            </div>
            <ScrollArea key={query || view} className="min-h-0 flex-1" fitWidth>
              <div className="p-3">
                {view === POPULAR && !query ? (
                  <AppGrid {...shown} apps={popular} />
                ) : (
                  <QueryState query={catalog}>
                    {({ data }) => <AppGrid {...shown} apps={appsIn(data)} />}
                  </QueryState>
                )}
              </div>
            </ScrollArea>
            <KeyHints />
          </div>
        </div>
      </Dialog.Content>
    </Dialog>
  );
};
