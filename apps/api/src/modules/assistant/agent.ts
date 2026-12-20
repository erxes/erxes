import {
  defineExtension,
  type GenerationHooks,
  GenerationTask,
  hook,
  section,
} from '@earendil-works/pi-durable';
import { assistantThreads, assistantWorks, type Caller, enterScope, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { memberOf } from '~/http/auth';
import type { Agent, AgentScope, UsedBy } from '~/modules/agents/agent';
import { subagentTool } from '~/modules/agents/subagent';
import { workspaceTools } from '~/modules/agents/workspace/workspaceTools';
import { apiTools, readFileTool, runCode } from '~/modules/apiTools/agentTools';
import type { Denial, ToolScope } from '~/modules/apiTools/calls';
import { installedPlugins, installedPluginsLine } from '~/modules/apiTools/plugins';
import { connectedMcpLine } from '~/modules/mcpClient/mcpTools';
import { webTools } from '~/modules/web/webTools';
import { ASSISTANT_AGENT, MEMBER_ENTRY } from './names';
import { connectedProviders } from './connectedProviders';
import { instructionsFor } from './instructions';
import { agentCaller, teamAgentOf } from './teamAgent';
import { canManageOrgSkills } from './assistantMemory.service';
import { assistantMind } from './assistantMind';

type Member = Extract<Caller, { type: 'user' }>;

import { modelsFor } from './providers';
import { referencesIn } from './references.service';
import { getSettings } from './settings.service';
import { trackSubagents } from './subagents.service';
import { createArtifactTool } from './tools/createArtifact';
import { checkMcpServer } from './tools/checkMcpServer';
import { showOnPage } from './tools/showOnPage';
import { listConnectable } from './tools/listConnectable';
import { talksWithEmployee, teamTools } from './tools/teamTools';
import { workTools } from './works/workTools';
import { uiProblem } from './ui';

const threadOf = async ({ orgId, key }: AgentScope) => {
  const [thread] = await withOrg(orgId, (tx) =>
    tx
      .select({
        userId: assistantThreads.userId,
        actsAs: assistantThreads.actsAs,
        background: assistantThreads.background,
        workId: assistantWorks.id,
        worker: assistantWorks.answeredBy,
      })
      .from(assistantThreads)
      .leftJoin(assistantWorks, eq(assistantWorks.threadId, assistantThreads.id))
      .where(eq(assistantThreads.id, key))
      .limit(1),
  );

  if (!thread) throw notFound('Thread');

  return thread;
};

type Thread = Awaited<ReturnType<typeof threadOf>>;

const filesOfThread = ({ key }: AgentScope, { actsAs, userId }: Thread) => ({
  agentId: actsAs,
  userId: actsAs ? null : userId,
  threadId: key,
});

const callerOf = async (
  orgId: string,
  thread: { userId: string; actsAs: string | null; worker: string | null },
): Promise<Member | null> => {
  if (thread.actsAs) return agentCaller(orgId, thread.actsAs, thread.worker ?? thread.userId);

  return memberOf(orgId, thread.userId);
};

const OWN_WORKFLOWS =
  'You can work on a schedule or when something happens. When the member asks you to do something regularly, at a time or whenever something happens, or to change, pause, resume, remove or run such work, call manageMyWorkflows at once, without asking them to confirm, then say in one line what runs and when it runs next.';

const agentInstructions = (
  { name, instructions }: { name: string; instructions: string },
  thread: Thread,
) =>
  [
    `You are ${name}, an agent on the team. Your own instructions:\n\n${instructions}`,
    ...(talksWithEmployee(thread) ? [OWN_WORKFLOWS] : []),
  ].join('\n\n');

const threadCaller = async (scope: AgentScope) => {
  const thread = await threadOf(scope);
  const member = await callerOf(scope.orgId, thread);

  if (!member) throw fail('UNAUTHORIZED', 'The member who started this chat is no longer active');

  return { thread, member };
};

const UI_CHECK = '[UI check]';

type OnYield = GenerationHooks['onYield'];

const askedForFix = async (api: Parameters<OnYield>[1], context: Parameters<OnYield>[2]) => {
  const { items } = await api.entries({}, 20, undefined, context);
  const asked = items.findIndex(({ kind }) => kind === MEMBER_ENTRY);
  const turn = asked < 0 ? items : items.slice(0, asked);

  return turn.some(({ model }) =>
    model?.some(
      (message) => message.role === 'user' && JSON.stringify(message.content).includes(UI_CHECK),
    ),
  );
};

const fixInterface: OnYield = async (answer, api, context) => {
  const reply = answer.content
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('');

  const problem = uiProblem(reply);

  if (!problem || (await askedForFix(api, context))) return undefined;

  return {
    continue: `${UI_CHECK} The panel could not draw an interface block in your last reply: ${problem} Reply with only the corrected interface, whole, in one <a2ui> block and no other text: it takes the place of every block in that reply, and the member already has the rest of it.`,
  };
};

interface Kit {
  scope: AgentScope;
  thread: Thread;
  tools: ToolScope;
  mindTools: Awaited<ReturnType<typeof assistantMind>>['tools'];
  codeMode: boolean;
  lastDenial: () => Denial | undefined;
}

/** What a subagent may use; a tool not named here stays with the conversation that delegates. */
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

const assistantTools = ({ scope, thread, tools, mindTools, codeMode, lastDenial }: Kit) => {
  const baseTools = [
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
    ...(thread.actsAs
      ? []
      : [
          listConnectable(scope.orgId, tools.caller),
          checkMcpServer(scope.orgId, tools.caller),
          showOnPage,
        ]),
    ...teamTools(scope.orgId, thread),
    ...webTools,
    ...mindTools,
    ...(codeMode ? [runCode(tools)] : []),
  ];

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

/** The in-product assistant: one conversation per thread, acting as the thread's member. */
export const assistantAgent: Agent = {
  name: ASSISTANT_AGENT,
  setup: async (scope) => {
    const { thread, member } = await threadCaller(scope);

    return enterScope(member, scope.orgId, () =>
      withOrg(scope.orgId, async (tx) => {
        const codeMode = (await getSettings(tx)).codeMode;
        const plugins = await installedPlugins(tx);
        const pluginsLine = installedPluginsLine(plugins);
        const own = thread.actsAs ? await teamAgentOf(tx, thread.actsAs) : undefined;

        const usedBy: UsedBy = own
          ? { source: 'agent', agentId: own.agent.id, userId: thread.worker ?? thread.userId }
          : { source: 'assistant', userId: thread.userId };

        const connected = await connectedProviders(tx, { usedBy });
        const mcpLine = await connectedMcpLine(tx);

        const mind = await assistantMind(tx, {
          orgId: scope.orgId,
          userId: thread.userId,
          agent: own?.agent,
          plugins,
          canManageOrg: async () => {
            const live = await callerOf(scope.orgId, await threadOf(scope));

            return live !== null && canManageOrgSkills(live);
          },
        });

        let lastDenial: Denial | undefined;

        const tools: ToolScope = {
          caller: async () => callerOf(scope.orgId, await threadOf(scope)),
          orgId: scope.orgId,
          unattended: true,
          plugins,
          apps: true,
          usedBy,
          agentFiles: filesOfThread(scope, thread),
          references: referencesIn(scope.orgId, scope.key),
          refused: (denial) => {
            lastDenial = denial;
          },
        };

        const keys = connected.flatMap(({ key }) => (key ? [key] : []));

        const kit = {
          scope,
          thread,
          tools,
          mindTools: mind.tools,
          codeMode,
          lastDenial: () => lastDenial,
        };

        const extension = defineExtension({
          name: 'assistant',
          tools: assistantTools(kit),
          sections: [
            section(
              'erxes',
              () =>
                instructionsFor({
                  now: new Date(),
                  master: !thread.actsAs,
                  codeMode,
                  mcpLine,
                  pluginsLine,
                }),
              { tag: false },
            ),
            ...(own
              ? [section('agent', () => agentInstructions(own.agent, thread), { tag: false })]
              : []),
            ...mind.sections,
          ],
          hooks: [hook(GenerationTask, { onYield: fixInterface })],
        });

        return {
          models: modelsFor(keys),
          extensions: [extension],
          usedBy,
          agent: { extensions: [extension] },
          shouldReopen: mind.shouldReopen,
        };
      }),
    );
  },
};
