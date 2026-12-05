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
import type { Agent, AgentScope } from '~/modules/agents/agent';
import { apiTools, runCode } from '~/modules/apiTools/agentTools';
import type { Denial, ToolScope } from '~/modules/apiTools/calls';
import { installedPlugins } from '~/modules/apiTools/plugins';
import { connectedMcpLine } from '~/modules/mcpClient/mcpTools';
import { webTools } from '~/modules/web/webTools';
import { ASSISTANT_AGENT, MEMBER_ENTRY } from './names';
import { connectedProviders } from './connectedProviders';
import { instructionsFor } from './instructions';
import { runnableKey } from './models.service';
import { agentCaller, teamAgentOf } from './teamAgent';

type Member = Extract<Caller, { type: 'user' }>;

import { modelsFor } from './providers';
import { referencesIn } from './references.service';
import { getSettings } from './settings.service';
import { loadSkill, skillsFor } from './skills/skills';
import { createArtifact } from './tools/createArtifact';
import { workTools } from './works/workTools';
import { uiProblem } from './ui';

const threadOf = async ({ orgId, key }: AgentScope) => {
  const [thread] = await withOrg(orgId, (tx) =>
    tx
      .select({
        userId: assistantThreads.userId,
        actsAs: assistantThreads.actsAs,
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

const callerOf = async (
  orgId: string,
  thread: { userId: string; actsAs: string | null; worker: string | null },
): Promise<Member | null> => {
  if (thread.actsAs) return agentCaller(orgId, thread.actsAs, thread.worker ?? thread.userId);

  const member = await memberOf(orgId, thread.userId);

  return member && { ...member, assistant: 'personal' };
};

const agentInstructions = ({ name, instructions }: { name: string; instructions: string }) =>
  `You are ${name}, an agent on the team. Your own instructions:\n\n${instructions}`;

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
    continue: `${UI_CHECK} The panel could not draw an interface block in your last reply: ${problem} Reply with only the corrected <a2ui> block and no other text; the member already has the rest of the reply.`,
  };
};

/** The in-product assistant: one conversation per thread, acting as the thread's member. */
export const assistantAgent: Agent = {
  name: ASSISTANT_AGENT,
  setup: async (scope) => {
    const { thread, member } = await threadCaller(scope);

    return enterScope(member, scope.orgId, async () => {
      const { keys, wanted, assistant } = await withOrg(scope.orgId, async (tx) => {
        const settings = await getSettings(tx);
        const { codeMode } = settings;
        const plugins = await installedPlugins(tx);
        const connected = await connectedProviders(tx);
        const skills = skillsFor(plugins);
        const own = thread.actsAs ? await teamAgentOf(tx, thread.actsAs) : undefined;
        const mcpLine = await connectedMcpLine(tx);

        let lastDenial: Denial | undefined;

        const tools: ToolScope = {
          caller: async () => callerOf(scope.orgId, await threadOf(scope)),
          orgId: scope.orgId,
          unattended: true,
          plugins,
          apps: true,
          references: referencesIn(scope.orgId, scope.key),
          refused: (denial) => {
            lastDenial = denial;
          },
        };

        const extension = defineExtension({
          name: 'assistant',
          tools: [
            ...apiTools(tools),
            ...(thread.workId
              ? workTools(scope.orgId, thread.workId, {
                  lastDenial: () => lastDenial,
                  permissions: async () => (await tools.caller())?.permissions ?? [],
                })
              : []),
            createArtifact,
            ...webTools,
            loadSkill(skills),
            ...(codeMode ? [runCode(tools)] : []),
          ],
          sections: [
            section('erxes', () => instructionsFor(new Date(), skills, codeMode, mcpLine), {
              tag: false,
            }),
            ...(own ? [section('agent', () => agentInstructions(own.agent), { tag: false })] : []),
          ],
          hooks: [hook(GenerationTask, { onYield: fixInterface })],
        });

        return {
          keys: connected.flatMap(({ key }) => (key ? [key] : [])),
          wanted: [
            { provider: settings.defaultProvider, model: settings.defaultModel },
            { provider: own?.agent.provider, model: own?.agent.model },
          ],
          assistant: extension,
        };
      });

      const runnable = await Promise.all(
        keys.map((key) =>
          runnableKey(
            key,
            wanted.flatMap(({ provider, model }) =>
              provider === key.provider && model ? [model] : [],
            ),
          ),
        ),
      );

      return {
        models: modelsFor(runnable),
        extensions: [assistant],
        agent: { extensions: [assistant] },
      };
    });
  },
};
