import { IconSearch } from '@tabler/icons-react';
import { Button, Command, Kbd, Spinner, useMediaQuery, usePageHotkey } from 'erxes-ui';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { modShortcut } from '~/lib/platform';
import { useCoreTabVertical } from '~/modules/navigation/coreTabSide';
import { CoreTabTooltip } from '~/modules/navigation/CoreTabTooltip';
import type { SearchBodyProps } from './SearchResults';

const SearchResults = lazyNamed(() => import('./SearchResults'), 'SearchResults');

/**
 * The top bar's search: favorites, apps, people, companies, products, team members,
 * units and every plugin's records in one box. Opens with its button or Ctrl/⌘ K.
 */
export const GlobalSearch = ({
  apps,
  appLabel,
  onOpenApp,
}: Omit<SearchBodyProps, 'text' | 'onDone'>) => {
  const { t } = useTranslation('common', { keyPrefix: 'search' });
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const label = t('title', 'Search');
  const workspaceLabel = t('workspace', 'Search workspace');
  const shortcut = modShortcut('K');
  const vertical = useCoreTabVertical();
  const wide = useMediaQuery('(min-width: 1024px)') && !vertical;

  usePageHotkey('mod+k', () => setOpen(true));

  const close = () => {
    setOpen(false);
    setText('');
  };

  return (
    <>
      <CoreTabTooltip label={`${workspaceLabel} (${shortcut})`}>
        <Button
          type="button"
          size={wide ? 'default' : 'icon'}
          variant={wide ? 'outline' : 'nav'}
          aria-label={wide ? undefined : workspaceLabel}
          aria-keyshortcuts="Control+K Meta+K"
          className={wide ? 'mr-1 w-64 shrink-0 justify-start' : 'shrink-0'}
          onClick={() => setOpen(true)}
        >
          <IconSearch className="size-4 shrink-0" />
          {wide && (
            <>
              <span className="truncate">{workspaceLabel}</span>
              <Kbd variant="foreground" className="ml-auto shrink-0">
                {shortcut}
              </Kbd>
            </>
          )}
        </Button>
      </CoreTabTooltip>
      <Command.Dialog
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={label}
        description={t('description', 'Search records and apps')}
        shouldFilter={false}
        className="max-w-2xl"
      >
        <Command.Input
          value={text}
          onValueChange={setText}
          placeholder={t('placeholder', 'Search people, companies, products and more')}
        />
        <Suspense fallback={<Spinner size="sm" className="my-3" />}>
          <SearchResults
            text={text}
            apps={apps}
            appLabel={appLabel}
            onOpenApp={onOpenApp}
            onDone={close}
          />
        </Suspense>
      </Command.Dialog>
    </>
  );
};
