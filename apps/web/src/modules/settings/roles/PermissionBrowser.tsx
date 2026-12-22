import type { PermissionInfo } from '@erxes/core-contract';
import { IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, InputGroup, Select } from 'erxes-ui';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NoMatches } from '~/components/NoMatches';
import { orpc } from '@erxes/core-contract/client';
import { SectionCard, type Access, columns } from './PermissionSectionCard';
import {
  filterSections,
  type GrantFilter,
  type PermissionSection,
  sectionsOf,
} from './permissionSections';

const GRANT_FILTERS: GrantFilter[] = ['all', 'granted', 'not-granted', 'giving'];

/** Plugin titles by name, from the registry; a plugin it does not list shows its key. */
const usePluginTitles = () => {
  const plugins = useQuery(
    orpc.plugins.list.queryOptions({
      staleTime: 60_000,
      select: ({ data }) =>
        new Map(data.flatMap(({ name, manifest }) => (manifest ? [[name, manifest.title]] : []))),
    }),
  );

  return plugins.data;
};

const Toolbar = ({
  query,
  filter,
  allOpen,
  onQuery,
  onFilter,
  onToggleAll,
}: {
  query: string;
  filter: GrantFilter;
  allOpen: boolean;
  onQuery: (query: string) => void;
  onFilter: (filter: GrantFilter) => void;
  onToggleAll?: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  const labels: Record<GrantFilter, string> = {
    all: t('filter-all', 'All'),
    granted: t('can-do'),
    giving: t('can-give'),
    'not-granted': t('filter-not-granted', 'Not granted'),
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pb-3">
      <InputGroup className="h-8 min-w-36 flex-1">
        <InputGroup.Addon>
          <IconSearch className="pointer-events-none size-3.5" />
        </InputGroup.Addon>
        <InputGroup.Input
          type="search"
          placeholder={t('search', 'Search permissions or plugins…')}
          aria-label={t('search', 'Search permissions or plugins…')}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </InputGroup>
      <Select value={filter} onValueChange={onFilter}>
        <Select.Trigger variant="bordered" aria-label={t('filter')} className="w-auto">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {GRANT_FILTERS.map((item) => (
            <Select.Item key={item} value={item}>
              {labels[item]}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      {onToggleAll && (
        <Button variant="ghost" size="sm" tone="muted" onClick={onToggleAll}>
          {allOpen ? t('collapse-all', 'Collapse all') : t('expand-all', 'Expand all')}
        </Button>
      )}
    </div>
  );
};

const Headings = ({ granted, giving }: { granted: number; giving: number }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  return (
    <div
      className={columns + ' rounded-t-lg border bg-muted/50 py-3 text-center text-xs font-medium'}
    >
      <span className="text-left">{t('permission')}</span>
      <span>
        {t('can-do')} <span className="text-muted-foreground">({granted})</span>
      </span>
      <span>
        {t('can-give')} <span className="text-muted-foreground">({giving})</span>
      </span>
    </div>
  );
};

/** Core and, when there are few, all plugins start open. */
const initialOpen = (sections: PermissionSection[]) =>
  new Set(
    sections
      .filter((section) => sections.length <= 3 || section.source === 'core')
      .map((section) => section.source),
  );

/**
 * Every permission a role can have, by source (core, then each plugin) and area: each source
 * folds shut, with a count and its plugin's ready-made sets. A search
 * or a filter opens every source.
 */
export const PermissionBrowser = ({
  catalog,
  ...access
}: Access & { catalog: PermissionInfo[] }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });
  const { granted, giving } = access;
  const titles = usePluginTitles();
  const sets = useQuery(orpc.roles.permissionSets.queryOptions({ staleTime: 60_000 }));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<GrantFilter>('all');

  const sections = useMemo(
    () =>
      sectionsOf(
        catalog.map((item) =>
          item.source === 'core'
            ? {
                ...item,
                label: t('actions.' + item.action.replaceAll('.', '-'), item.label),
                group: t('groups.' + item.group, item.group),
              }
            : item,
        ),
        sets.data?.data ?? [],
        (source) => (source === 'core' ? t('core', 'Core') : (titles?.get(source) ?? source)),
      ),
    [catalog, sets.data, titles, t],
  );

  const [open, setOpen] = useState(() => initialOpen(sections));
  const shown = filterSections(sections, query, filter, granted, giving);
  const allOpen = shown.every((section) => open.has(section.source));
  const openEvery = () => setOpen(new Set(sections.map((section) => section.source)));

  const toggleOne = (source: string, next: boolean) => {
    const changed = new Set(open);

    if (next) changed.add(source);
    else changed.delete(source);

    setOpen(changed);
  };

  return (
    <div>
      <div className="sticky top-0 z-10 bg-background pt-1">
        <Toolbar
          query={query}
          filter={filter}
          allOpen={allOpen}
          onQuery={(next) => {
            setQuery(next);
            openEvery();
          }}
          onFilter={(next) => {
            setFilter(next);
            openEvery();
          }}
          onToggleAll={
            sections.length === 1 ? undefined : () => (allOpen ? setOpen(new Set()) : openEvery())
          }
        />
        <Headings granted={granted.size} giving={giving.size} />
      </div>
      <div className="divide-y rounded-b-lg border-x border-b">
        {shown.length === 0 ? (
          <NoMatches
            title={t('no-match', 'No permissions match')}
            description={t('no-match-description', 'Try another word or show all.')}
          />
        ) : (
          shown.map((section) => (
            <SectionCard
              key={section.source}
              single={sections.length === 1}
              section={section}
              open={open.has(section.source)}
              {...access}
              onOpenChange={(next) => toggleOne(section.source, next)}
            />
          ))
        )}
      </div>
    </div>
  );
};
