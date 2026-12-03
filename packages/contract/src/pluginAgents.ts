import { AGENT_AUDIENCES, AGENT_WHEN_BUSY } from '@erxes/core-db/assistantEnums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import {
  AGENT_RUNS_MAX,
  Agent,
  AgentAnswer,
  AgentRun,
  AgentRunUsage,
  AgentSettings,
} from './agents';
import { ApiKey } from './apiKeys';
import { Id, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import { AgentConversationKey, IntegrationKey, PluginName } from './values';

/** An agent's key in its plugin's manifest (`helper`), with an integration key's slug. */
export const PluginAgentKey = IntegrationKey;

/**
 * A kind of agent a plugin runs on core's engine (`helper`). Core asks the plugin for each
 * conversation's setup at `<api.url>/agents/<key>/setup`; running one needs the `agents:run` scope.
 */
export const PluginAgent = z.object({
  key: PluginAgentKey,
  name: z.string().trim().min(1).max(80),
  /** One line on what it does, shown to the owner who approves `agents:run`. */
  summary: z.string().trim().min(1).max(300),
});

/** The manifest's `agents`, each key once, at most 20. */
export const PluginAgents = z
  .array(PluginAgent)
  .max(20)
  .refine((list) => new Set(list.map((agent) => agent.key)).size === list.length, 'each key once');

/**
 * One conversation of a plugin's agent: the agent's `key`, the plugin's id for one configured
 * agent (`instance`, such as a row id) and its key for one chat (`conversation`).
 */
export const PluginAgentConversation = z.object({
  key: PluginAgentKey,
  instance: AgentConversationKey,
  conversation: AgentConversationKey,
});

export type PluginAgentConversation = z.infer<typeof PluginAgentConversation>;

/**
 * What core POSTs to `<api.url>/agents/<key>/setup` when a server opens a conversation; `userId`
 * is the member whose chat it is (`pluginThread`, or one they started), null for a conversation
 * of the plugin's own, and `permissions` that member's actions in this plugin. A member picks the
 * `instance` of a chat they start, so the setup checks that `userId` may use it, and answers 403
 * when they may not (the member then gets 403 `AGENT_REFUSED`). Any other answer but 200 is a
 * failure (502 `AGENT_RUN_FAILED`).
 */
export const PluginAgentSetupRequest = PluginAgentConversation.extend({
  orgId: Id,
  userId: Id.nullable().optional(),
  permissions: z.array(z.string()).optional(),
});

export type PluginAgentSetupRequest = z.infer<typeof PluginAgentSetupRequest>;

/**
 * Who the agent talks with: `customer` (the default) keeps permissions and errors to itself and
 * hands off to a person; `team` talks with members, names internal records and says which
 * permission a refused call needs and who lacks it.
 */
export const PluginAgentAudience = z.enum(AGENT_AUDIENCES);

export type PluginAgentAudience = z.infer<typeof PluginAgentAudience>;

/**
 * The plugin's answer to a setup request: what the run needs. Null provider and model: the
 * organisation's default. `keyId`: an API key made for this plugin (`apiKeys.create` with
 * `plugin`) whose rules the agent acts by; null: no API tools, it answers from its instructions.
 * `portalId` gives it the portal's guest routes, and `customerId` that customer's own; a `team`
 * agent takes neither. `agentId` instead runs one of the organisation's made agents the plugin
 * runs In Team (`runsTeamAgents`, `agents.pluginTeam`) with its own model, key and web, which the
 * answer doesn't name, and its own instructions followed by the answer's `instructions`, if any;
 * another agent fails the run with 404 NOT_FOUND. `apiTools: false` runs it without API tools,
 * whatever its key, for a run that only reads the text it is given; it then takes no `keyId` or
 * `portalId`.
 */
export const PluginAgentSetup = z
  .object({
    instructions: AgentSettings.shape.instructions.optional(),
    agentId: Id.nullable().default(null),
    apiTools: z.boolean().default(true),
    provider: AgentSettings.shape.provider.default(null),
    model: AgentSettings.shape.model.default(null),
    web: AgentSettings.shape.web.default(false),
    keyId: Id.nullable().default(null),
    portalId: AgentSettings.shape.portalId.default(null),
    customerId: Id.nullable().default(null),
    audience: PluginAgentAudience.default('customer'),
  })
  .refine((setup) => setup.agentId !== null || setup.instructions !== undefined, {
    message: 'instructions, or the agentId of a made agent it runs',
    path: ['instructions'],
  })
  .refine(
    (setup) =>
      setup.agentId === null ||
      (setup.provider === null && setup.model === null && setup.keyId === null && !setup.web),
    {
      message: 'a made agent runs with its own model, key and web',
      path: ['agentId'],
    },
  )
  .refine((setup) => setup.apiTools || (setup.keyId === null && setup.portalId === null), {
    message: 'a run without API tools takes no key or portal',
    path: ['apiTools'],
  })
  .refine((setup) => setup.customerId === null || setup.portalId !== null, {
    message: 'a customer goes with a portal',
    path: ['customerId'],
  })
  .refine((setup) => setup.audience === 'customer' || setup.portalId === null, {
    message: 'a team agent serves no portal',
    path: ['portalId'],
  });

export type PluginAgentSetup = z.infer<typeof PluginAgentSetup>;

/** The conversation a plugin agent's run event is about; only `plugin` receives it. */
const PluginAgentRunEvent = PluginAgentConversation.extend({ plugin: PluginName });

/** `core.plugin_agent.finished`: the run's answer and the tokens it used. */
export const PluginAgentFinished = AgentAnswer.extend(PluginAgentRunEvent.shape).extend(
  AgentRunUsage.shape,
);

/** `core.plugin_agent.failed`: why a run started with `pluginSubmit` gave no answer, and the tokens it used. */
export const PluginAgentFailed = PluginAgentRunEvent.extend({ reason: z.string() }).extend(
  AgentRunUsage.shape,
);

/** `core.plugin_agent.handed_off`: the agent gave the conversation to a person, after `finished`. */
export const PluginAgentHandedOff = PluginAgentRunEvent.extend({ reason: z.string() });

const Text = z.string().trim().min(1).max(20_000);

const Message = PluginAgentConversation.extend({
  text: Text,
  forUserId: Id.optional(),
  shown: Text.optional(),
});

const FOR_USER =
  "forUserId: an active member of the organisation the run acts for: it may do only what both the key and the member may, and a refused call names who lacks the permission; 404 NOT_FOUND for anyone else (off, a bot, another organisation's). Plugin routes the agent calls get that member as the session's user, and the key in agentKey. Without forUserId the run has the key's own rights: that is for the plugin's own background work, so a run a person starts must always name them. A conversation that serves a portal takes none. In a member's chat (conversation: a pluginThread id) every run acts for that member, with or without forUserId, and forUserId may name only them. shown: in that chat, what the member sees of the message, marked as posted by the plugin (never as theirs), next to the text the agent got; 404 outside a member's chat";

const PluginThreadInput = z.object({
  key: PluginAgentKey,
  instance: AgentConversationKey,
  forUserId: Id,
  title: z.string().trim().min(1).max(120).optional(),
});

const PATH = '/plugin-agents/{key}/{instance}/{conversation}';

const {
  AGENT_REFUSED,
  AGENT_RUN_FAILED,
  ASSISTANT_BUSY,
  ASSISTANT_KEY_UNREADABLE,
  ASSISTANT_NO_CONNECTION,
} = ERRORS;

const base = oc.errors(COMMON_ERRORS);

const running = base.errors({
  AGENT_REFUSED,
  AGENT_RUN_FAILED,
  ASSISTANT_BUSY,
  ASSISTANT_KEY_UNREADABLE,
  ASSISTANT_NO_CONNECTION,
});

const SETUP_FAILS =
  "403 AGENT_REFUSED: the plugin's setup answered 403, refusing this conversation (data.plugin names it). 502 AGENT_RUN_FAILED: the plugin's setup failed or answered badly; a plugin calling sees why, a member does not. 403 KEY_NOT_ALLOWED: the setup named a key that isn't this plugin's. 404 NOT_FOUND: the setup named an agentId the plugin doesn't run";

/**
 * A plugin runs its own agents (the manifest's `agents`, scope `agents:run`) in `agentsContract`.
 * 404 for an agent key the manifest doesn't declare.
 */
export const pluginAgentsContract = {
  pluginThread: base
    .route({
      method: 'POST',
      path: '/plugin-agents/{key}/{instance}/threads',
      summary: "Open a member's chat with the plugin's agent",
      description:
        "Open a conversation of the plugin's own agent about instance in core's assistant chat of one member, forUserId, an active member (else 404) who may use the assistant (else 403 NOT_ALLOWED, permission assistant.chat), who alone reads it. Every message the plugin sends there shows in the chat as posted by the plugin. Send to it with pluginSubmit or pluginAsk, the threadId as conversation: each run acts for that member",
    })
    .input(PluginThreadInput)
    .output(z.object({ threadId: Id })),
  pluginSubmit: running
    .route({
      method: 'POST',
      path: `${PATH}/messages`,
      summary: "Send a message to the plugin's agent",
      description: `Start a run in one conversation of the plugin's own agent and return at once. Core asks the plugin's setup route for what it runs with, and sends core.plugin_agent.finished or core.plugin_agent.failed to this plugin, then core.plugin_agent.handed_off when the agent gives the conversation to a person. requestId makes a retry land once. whenBusy, while a run is working: steer adds the message to that run after its current tool round, so it answers both in one finished event; followUp (the default) starts the next run once it answers. ${FOR_USER}. ${SETUP_FAILS}`,
    })
    .input(
      Message.extend({
        requestId: z.string().min(1).max(128).optional(),
        whenBusy: z.enum(AGENT_WHEN_BUSY).optional(),
      }),
    )
    .output(z.object({ ok: z.literal(true) })),
  pluginAsk: running
    .route({
      method: 'POST',
      path: `${PATH}/ask`,
      summary: "Ask the plugin's agent and wait",
      description: `Send a message into one conversation of the plugin's own agent and wait for the answer, with the model that gave it and why it handed off. ${FOR_USER}. ${SETUP_FAILS}; also when the run ends without an answer`,
    })
    .input(Message)
    .output(AgentAnswer.extend({ model: z.string(), handedOff: z.string().nullable() })),
  pluginRuns: base
    .route({
      method: 'GET',
      path: `${PATH}/runs`,
      summary: "List the plugin agent's runs",
      description: `The latest runs of one conversation of the plugin's own agent, newest first, each with its model and its searchApi and callApi calls. At most ${AGENT_RUNS_MAX}`,
    })
    .input(PluginAgentConversation)
    .output(z.object({ data: z.array(AgentRun).max(AGENT_RUNS_MAX) })),
  pluginRestart: base
    .route({
      method: 'POST',
      path: `${PATH}/restart`,
      summary: "Restart the plugin agent's conversation",
      description:
        'Forget what the agent said in one conversation, so its next message starts afresh',
    })
    .input(PluginAgentConversation)
    .output(z.object({ ok: z.literal(true) })),
  pluginTeam: base
    .route({
      method: 'GET',
      path: '/plugin-agents/team',
      summary: 'List the team agents the plugin runs',
      description:
        "The organisation's made agents that are In Team with the plugin's bot as their account (a manifest with runsTeamAgents): userId is the bot that what they are assigned or mentioned in reaches, and keyRules what the agent's key may do. A setup answer's agentId runs one",
    })
    .output(
      listOf(
        Agent.extend({
          keyRules: ApiKey.pick({ areas: true, pluginAccess: true, actions: true }),
        }),
      ),
    ),
};
