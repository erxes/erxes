import { ServerUrl } from '@erxes/core-contract/mcpServers';
import { type Caller, enterScope } from '@erxes/core-db';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { agentTool } from '~/modules/agents/tool';
import { probeServer } from '~/modules/mcpClient/mcpServers.service';

type Member = Extract<Caller, { type: 'user' }>;

const tested = async (url: string) => {
  const probe = await probeServer(url);

  return {
    name: probe.serverName,
    ways: probe.authMethods,
    recommended: probe.auth,
    signIn: probe.oauth && { ready: probe.oauth.ready, refused: probe.oauth.refused },
    toolsCount: probe.tools.length,
  };
};

export const checkMcpServer = (orgId: string, caller: () => Promise<Member | null>) =>
  agentTool({
    name: 'checkMcpServer',
    description:
      "Tests an outside MCP server address before you show its Connect card: whether it answers, and the ways this organisation can connect to it. ways lists them (oauth is sign-in, bearer a token, headers custom headers, none an open server) and recommended is the one to lead with. signIn.ready false means sign-in needs the member's own app from that service; signIn.refused says why the service turned erxes away. It fails with the reason when no MCP server answers there. It reads no keys or tokens.",
    input: z.object({ url: ServerUrl }),
    execute: async ({ url }) => {
      const member = await caller();

      if (!member)
        throw fail('UNAUTHORIZED', 'The member who started this chat is no longer active');

      return enterScope(member, orgId, () => tested(url));
    },
  });
