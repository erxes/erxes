import type { DataField } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useStageName } from '~/modules/leads/i18n';
import { leadStagesQuery } from '~/modules/leads/useLeads';
import { usePluginText } from '~/modules/plugins/pluginText';
import { categoryTree } from '~/modules/products/categories/categoryTree';

/** `record`: what an event that holds the entry whole has of it, when that is more than its name. */
type PickOption = { value: string; label: string; record?: Record<string, unknown> };

/** Products are searched instead (`useProductOptions`). */
type PickList = Exclude<DataField['pickFrom'], 'product'>;

/** One of core's lists, as an event's value is picked from it; only the list named is loaded. */
export const usePickList = (from: PickList) => {
  const stageName = useStageName();
  const pluginText = usePluginText();
  const unitKind = from === 'department' ? from : 'branch';

  const categories = useQuery(
    orpc.productCategories.list.queryOptions({
      enabled: from === 'category',
      select: ({ data }): PickOption[] =>
        categoryTree(data).map(({ category, path }) => ({ value: category.id, label: path })),
    }),
  );

  const units = useQuery(
    orpc.units.list.queryOptions({
      input: { kind: unitKind },
      enabled: from === unitKind,
      select: ({ data }): PickOption[] => data.map(({ id, name }) => ({ value: id, label: name })),
    }),
  );

  const stages = useQuery({
    ...leadStagesQuery(),
    enabled: from === 'lead_stage',
    select: ({ data }): PickOption[] =>
      data.map(({ id, name, kind, color }) => ({
        value: id,
        label: stageName(name),
        record: { id, name, kind, color },
      })),
  });

  const portals = useQuery(
    orpc.portals.list.queryOptions({
      enabled: from === 'portal',
      select: ({ data }): PickOption[] => data.map(({ id, name }) => ({ value: id, label: name })),
    }),
  );

  const plugins = useQuery(
    orpc.plugins.list.queryOptions({
      enabled: from === 'plugin',
      select: ({ data }): PickOption[] => [
        { value: 'core', label: 'erxes' },
        ...data
          .filter(({ installation }) => installation?.status === 'active')
          .map(({ name, manifest }) => ({
            value: name,
            label: pluginText(name, manifest?.title ?? name),
          })),
      ],
    }),
  );

  const integrations = useQuery(
    orpc.integrations.list.queryOptions({
      enabled: from === 'integration',
      select: ({ data }): PickOption[] =>
        data.map(({ key, name, plugin }) => ({
          value: key,
          label: plugin ? pluginText(plugin, name) : name,
        })),
    }),
  );

  const lists = {
    category: categories,
    branch: units,
    department: units,
    lead_stage: stages,
    portal: portals,
    plugin: plugins,
    integration: integrations,
  };

  const query = from && lists[from];

  return {
    options: query?.data ?? [],
    loading: Boolean(query?.isPending),
    error: query?.error ?? null,
  };
};
