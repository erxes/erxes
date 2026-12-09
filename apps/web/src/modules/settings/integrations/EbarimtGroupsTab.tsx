import { orpc, productQueries } from '@erxes/core-contract/client';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Empty, InputGroup, SelectProduct, Spinner, ToggleGroup } from 'erxes-ui';
import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { useDebounce } from 'use-debounce';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';
import { pickedId } from './pickedIds';
import { GroupDialog, GroupRow, KEY_PREFIX } from './EbarimtProductGroups';

const STATES = ['active', 'inactive'] as const;

/** The list's filters, kept in the address: text, main or sub product, on or off. */
const useGroupFilters = () =>
  useQueryStates({
    q: parseAsString,
    main: parseAsString,
    sub: parseAsString,
    state: parseAsStringLiteral(STATES),
  });

type Filters = ReturnType<typeof useGroupFilters>[0];

type SetFilters = ReturnType<typeof useGroupFilters>[1];

const FilterBar = ({ filters, onChange }: { filters: Filters; onChange: SetFilters }) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <InputGroup className="h-8 w-full sm:w-56">
        <InputGroup.Addon>
          <IconSearch className="pointer-events-none size-3.5" />
        </InputGroup.Addon>
        <InputGroup.Input
          type="search"
          placeholder={t('search', 'Search products…')}
          aria-label={t('search', 'Search products…')}
          value={filters.q ?? ''}
          onChange={(event) => void onChange({ q: event.target.value || null })}
        />
      </InputGroup>
      <SelectProduct.Field
        products={productQueries}
        className="h-8 w-full sm:w-48"
        placeholder={t('main', 'Main product')}
        value={filters.main}
        onValueChange={(value) => void onChange({ main: pickedId(value) })}
      />
      <SelectProduct.Field
        products={productQueries}
        className="h-8 w-full sm:w-48"
        placeholder={t('sub', 'Sub product')}
        value={filters.sub}
        onValueChange={(value) => void onChange({ sub: pickedId(value) })}
      />
      <ToggleGroup
        variant="outline"
        size="sm"
        aria-label={t('state', 'Groups by state')}
        value={[filters.state ?? 'all']}
        onValueChange={([next]) =>
          void onChange({ state: STATES.find((state) => state === next) ?? null })
        }
      >
        <ToggleGroup.Item value="all">{t('all', 'All')}</ToggleGroup.Item>
        <ToggleGroup.Item value="active">{t('active', 'Active')}</ToggleGroup.Item>
        <ToggleGroup.Item value="inactive">{t('inactive', 'Inactive')}</ToggleGroup.Item>
      </ToggleGroup>
    </div>
  );
};

/** The groups the filters find, in the order they apply, a page at a time. */
const useGroups = (filters: Filters) => {
  const [search] = useDebounce(filters.q?.trim() ?? '', 300);

  return useInfiniteQuery(
    orpc.ebarimt.productGroups.infiniteOptions({
      input: (page) => ({
        ...page,
        ...(search && { search }),
        ...(filters.main && { mainProductId: filters.main }),
        ...(filters.sub && { subProductId: filters.sub }),
        ...(filters.state && { isActive: filters.state === 'active' }),
      }),
      ...forwardPaging(50),
    }),
  );
};

/**
 * The organisation's product groups: a main product sold with a sub product (a drink and its
 * bottle deposit) goes on the receipt as one line, priced together. Found by product or state.
 */
export const EbarimtProductGroups = () => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const [filters, setFilters] = useGroupFilters();
  const groups = useGroups(filters);
  const total = groups.data?.pages[0]?.totalCount;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-4">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {t(
            'help',
            'A main product sold with its sub product goes on the receipt as one line: as many pairs as both lines hold, priced together. What is left of either stays on its own line. Groups apply in order.',
          )}
        </p>
        <GroupDialog group={null} button={<Button size="sm" />}>
          <IconPlus />
          {t('add', 'Add group')}
        </GroupDialog>
      </div>
      <FilterBar filters={filters} onChange={setFilters} />
      <QueryState
        query={groups}
        isEmpty={({ pages }) => !pages[0]?.data.length}
        empty={
          <Empty size="sm" variant="outline">
            <Empty.Description>
              {t('empty', 'No groups: every product goes on the receipt as its own line.')}
            </Empty.Description>
          </Empty>
        }
      >
        {({ pages }) => (
          <div className="space-y-1">
            {total !== undefined && (
              <p className="text-xs text-muted-foreground">
                {t('count', '{{count}} groups', { count: total })}
              </p>
            )}
            <ul className="divide-y rounded-lg border">
              {pages
                .flatMap((page) => page.data)
                .map((group) => (
                  <GroupRow key={group.id} group={group} />
                ))}
            </ul>
          </div>
        )}
      </QueryState>
      {groups.hasNextPage && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={groups.isFetchingNextPage}
          onClick={() => void groups.fetchNextPage()}
        >
          {groups.isFetchingNextPage ? <Spinner size="sm" /> : t('more', 'Show more')}
        </Button>
      )}
    </div>
  );
};
