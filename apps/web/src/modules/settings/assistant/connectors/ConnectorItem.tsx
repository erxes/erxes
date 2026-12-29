import type { McpServer } from '@erxes/core-contract/mcpServers';
import { AppRow } from './AppRow';
import { ConnectorRow } from './ConnectorRow';
import type { AppConnectFlow } from './useAppConnect';

const isApp = ({ transport }: McpServer) => transport === 'vault';

/** Connected apps, then custom MCP servers. */
export const appsFirst = (servers: McpServer[]) =>
  servers.toSorted((a, b) => Number(isApp(b)) - Number(isApp(a)));

/** One connector in a list: a connected app or a custom MCP server. */
export const ConnectorItem = ({
  server,
  flow,
  returnTo,
}: {
  server: McpServer;
  flow: AppConnectFlow;
  /** The page a custom MCP's sign-in comes back to, when it isn't Connectors. */
  returnTo?: string;
}) =>
  isApp(server) ? (
    <AppRow
      server={server}
      connecting={flow.connecting !== null}
      onReconnect={(slug) =>
        flow.connect({ slug, scope: server.scope, name: server.name, reconnectId: server.id })
      }
    />
  ) : (
    <ConnectorRow server={server} returnTo={returnTo} />
  );
