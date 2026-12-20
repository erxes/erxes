import type { Caller } from '@erxes/core-db';
import type { AgentScope } from '~/modules/agents/agent';
import { subagentTool } from '~/modules/agents/subagent';
import { workspaceTools } from '~/modules/agents/workspace/workspaceTools';
import { apiTools, readFileTool, runCode } from '~/modules/apiTools/agentTools';
import type { Denial, ToolScope } from '~/modules/apiTools/calls';
import { webTools } from '~/modules/web/webTools';
import type { assistantMind } from './assistantMind';
import { delegates, type RunKind } from './runKind';
import { trackSubagents } from './subagents.service';
import { checkMcpServer } from './tools/checkMcpServer';
import { createArtifactTool } from './tools/createArtifact';
import { listConnectable } from './tools/listConnectable';
import { showOnPage } from './tools/showOnPage';
import { teamTools } from './tools/teamTools';
import { workTools } from './works/workTools';

type Member = Extract<Caller, { type: 'user' }>;

export interface Kit {
  scope: AgentScope;
  thread: { userId: string; actsAs: string | null; workId: string | null; kind: RunKind };
  tools: ToolScope;
  mindTools: Awaited<ReturnType<typeof assistantMind>>['tools'];
  codeMode: boolean;
  web: boolean;
  speaker: () => Promise<Member | null>;
  lastDenial: () => Denial | undefined;
}

const SUBAGENT_TOOLS = new Set([
  'searchApi',
  'callApi',
  'runCode',
  'readFile',
  'listWorkspace',
  'writeWorkspace',
  'deleteWorkspace',
  'loadSkill',
  'webSearch',
  'readWebPage',
]);

const personalTools = ({ scope, thread, tools }: Kit) =>
  thread.kind === 'personal'
    ? [
        listConnectable(scope.orgId, tools.caller),
        checkMcpServer(scope.orgId, tools.caller),
        showOnPage,
      ]
    : [];

const baseToolsOf = (kit: Kit) => {
  const { scope, thread, tools, lastDenial } = kit;

  return [
    ...apiTools({ ...tools, keepsLongResults: true }),
    readFileTool(tools),
    ...workspaceTools(tools),
    ...(thread.workId
      ? workTools(scope.orgId, thread.workId, {
          lastDenial,
          permissions: async () => (await tools.caller())?.permissions ?? [],
        })
      : []),
    createArtifactTool(tools),
    ...personalTools(kit),
    ...teamTools(scope.orgId, thread, kit.speaker),
    ...(kit.web ? webTools : []),
    ...kit.mindTools,
    ...(kit.codeMode ? [runCode(tools)] : []),
  ];
};

export const assistantTools = (kit: Kit) => {
  const baseTools = baseToolsOf(kit);
  const { scope, thread } = kit;

  if (!delegates(thread.kind)) return baseTools;

  const delegate = subagentTool({
    observer: trackSubagents(scope.orgId, {
      id: scope.key,
      userId: thread.userId,
      actsAs: thread.actsAs,
    }),
    excludedTools: () => [delegate, ...baseTools.filter((tool) => !SUBAGENT_TOOLS.has(tool.name))],
  });

  return [...baseTools, delegate];
};
