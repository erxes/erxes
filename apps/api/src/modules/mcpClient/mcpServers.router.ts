import { unscoped } from '~/orpc';
import { appCatalog } from './apps';
import {
  createServer,
  getServer,
  listServers,
  probeServer,
  removeServer,
} from './mcpServers.service';
import { syncServer, updateServer } from './serverChanges';
import { authorizeServer } from './signIn';

const { assistant } = unscoped;

export const mcpServersRouter = {
  probeMcpServer: assistant.probeMcpServer.handler(({ input }) => probeServer(input.url)),
  mcpServers: assistant.mcpServers.handler(() => listServers()),
  mcpServer: assistant.mcpServer.handler(({ input }) => getServer(input.id)),
  addMcpServer: assistant.addMcpServer.handler(({ input }) => createServer(input)),
  updateMcpServer: assistant.updateMcpServer.handler(({ input }) => updateServer(input)),
  removeMcpServer: assistant.removeMcpServer.handler(({ input }) => removeServer(input.id)),
  syncMcpServer: assistant.syncMcpServer.handler(({ input }) => syncServer(input.id)),
  authorizeMcpServer: assistant.authorizeMcpServer.handler(({ input }) => authorizeServer(input)),
  mcpApps: assistant.mcpApps.handler(async () => ({ data: await appCatalog() })),
};
