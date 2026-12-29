import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { CATEGORIES } from './catalog';
import { useConnected } from './ConnectedSection';
import type { View } from './IntegrationViews';
import { useServiceGroups } from './ServiceSections';
import { useOrgConnectors } from './useOrgConnectors';

const LISTS = ['connected', 'apps'] as const;

const PARAMS = {
  q: parseAsString.withDefault(''),
  view: parseAsStringLiteral(LISTS),
  category: parseAsStringLiteral(CATEGORIES),
};

/** What Settings › Integrations shows: the search and view in its address, and what they find. */
export const useIntegrationsHub = () => {
  const [params, setParams] = useQueryStates(PARAMS);
  const search = params.q.trim();
  const { listed, groups } = useServiceGroups(search);
  const { query: servers, ...connectors } = useOrgConnectors(search);
  const { query: connections, ...connected } = useConnected(search, connectors.servers);
  const queries = [listed, connections, servers];

  const viewOf = (): View => {
    // A category no service is in is no filter, nor are the apps where none can be shared.
    if (groups.some(({ category }) => category === params.category))
      return params.category ?? 'all';

    return (params.view === 'apps' && !connectors.apps.offered ? null : params.view) ?? 'all';
  };

  return {
    typed: params.q,
    search,
    view: viewOf(),
    groups,
    connected,
    ...connectors,
    loading: queries.some(({ isLoading }) => isLoading),
    failed: queries.filter(({ isError }) => isError),
    onSearch: (q: string) => void setParams({ q }),
    /** Each view is a step in the browser's history, so Back returns to the one before. */
    onView: (next: View) =>
      void setParams(
        {
          view: LISTS.find((list) => list === next) ?? null,
          category: CATEGORIES.find((category) => category === next) ?? null,
        },
        { history: 'push' },
      ),
  };
};

export type IntegrationsHub = ReturnType<typeof useIntegrationsHub>;
