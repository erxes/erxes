import { AGENT_AUDIENCES, AGENT_WHEN_BUSY } from '@erxes/core-db/assistantEnums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { AGENT_RUNS_MAX, AgentAnswer, AgentRun, AgentRunUsage, AgentSettings } from './agents';
import { Id, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';
import {
  AGENT_APPROVALS_MAX,
  PluginAgentActionInfo,
  PluginAgentActions,
  PluginAgentApproval,
  PluginAgentDecided,
  PluginAgentDecision,
} from './pluginAgentActions';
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
 * agent takes neither. `actions` are the owner's rules for what it may change, and what lets an
 * agent without a key change anything on its portal; without `actions` the key alone decides.
 * `knowledge` gives it `searchKnowledge`, which the plugin answers at
 * `<api.url>/agents/<key>/knowledge` (`PluginAgentKnowledgeRequest`).
 */
export const PluginAgentSetup = AgentSettings.pick({ instructions: true })
  .extend({
    provider: AgentSettings.shape.provider.default(null),
    model: AgentSettings.shape.model.default(null),
    web: AgentSettings.shape.web.default(false),
    memory: AgentSettings.shape.memory.default(false),
    keyId: Id.nullable().default(null),
    portalId: AgentSettings.shape.portalId.default(null),
    customerId: Id.nullable().default(null),
    audience: PluginAgentAudience.default('customer'),
    knowledge: z.boolean().default(false),
    actions: PluginAgentActions.optional(),
  })
  .refine((setup) => setup.customerId === null || setup.portalId !== null, {
    message: 'a customer goes with a portal',
    path: ['customerId'],
  })
  .refine((setup) => setup.audience === 'customer' || setup.portalId === null, {
    message: 'a team agent serves no portal',
    path: ['portalId'],
  })
  .refine((setup) => setup.audience === 'customer' || setup.actions === undefined, {
    message: "a team agent acts by its member's permissions",
    path: ['actions'],
  });

export type PluginAgentSetup = z.infer<typeof PluginAgentSetup>;

/** What an agent may search its plugin's knowledge for: a few words. */
export const PluginAgentQuery = z.string().trim().min(1).max(200);

/**
 * What core POSTs to `<api.url>/agents/<key>/knowledge` when an agent whose setup said
 * `knowledge` searches. The plugin answers `PluginAgentKnowledge` within 10 s, with only what
 * this `instance` may tell: whoever the agent talks with can read it all.
 */
export const PluginAgentKnowledgeRequest = PluginAgentConversation.extend({
  orgId: Id,
  query: PluginAgentQuery,
});

export type PluginAgentKnowledgeRequest = z.infer<typeof PluginAgentKnowledgeRequest>;

/** Up to five passages that fit the query, the best first; `url` is where the customer reads on. */
export const PluginAgentKnowledge = z.object({
  data: z
    .array(
      z.object({
        title: z.string().max(300),
        text: z.string().max(4000),
        url: z.string().max(2000).nullable().default(null),
      }),
    )
    .max(5),
});

export type PluginAgentKnowledge = z.infer<typeof PluginAgentKnowledge>;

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

/**
 * `core.plugin_agent.approval_requested`: the agent wants to make a call its owner's rules hold
 * back; `pluginApprovals` has the whole of it and `pluginDecide` answers it before `expiresAt`.
 */
export const PluginAgentApprovalRequested = PluginAgentRunEvent.extend({
  approvalId: Id,
  summary: z.string(),
  amount: z.int().nullable(),
  currency: z.string().nullable(),
  expiresAt: z.iso.datetime(),
});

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
  "403 AGENT_REFUSED: the plugin's setup answered 403, refusing this conversation (data.plugin names it). 502 AGENT_RUN_FAILED: the plugin's setup failed or answered badly; a plugin calling sees why, a member does not. 403 KEY_NOT_ALLOWED: the setup named a key that isn't this plugin's";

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
  pluginActions: base
    .route({
      method: 'GET',
      path: '/plugin-agents/{key}/portals/{portalId}/actions',
      summary: 'List what an agent can change on a portal',
      description:
        "The routes that change something an agent of the plugin's could call for this portal's visitors and customers, to set its rules (actions in its setup). hasAmount: the call carries its amount and currency, so a rule can have a limit",
    })
    .input(z.object({ key: PluginAgentKey, portalId: Id }))
    .output(listOf(PluginAgentActionInfo)),
  pluginApprovals: base
    .route({
      method: 'GET',
      path: `${PATH}/approvals`,
      summary: "List the calls the plugin's agent asked about",
      description: `The latest calls in one conversation that the owner's rules held back for a person, newest first, each with its exact input and how it stands. At most ${AGENT_APPROVALS_MAX}`,
    })
    .input(PluginAgentConversation)
    .output(z.object({ data: z.array(PluginAgentApproval).max(AGENT_APPROVALS_MAX) })),
  pluginDecide: base
    .errors({ AGENT_RUN_FAILED })
    .route({
      method: 'POST',
      path: '/plugin-agents/approvals/{id}/decide',
      summary: 'Approve or decline a call an agent asked about',
      description:
        "Say yes or no for a member, whom the plugin already checked may decide. approve makes exactly the stored call, once: a second approve answers how the first stands. Core asks the setup again first, and cancels when it now refuses the call, tests, or names another customer or portal. resume tells the agent the outcome, so it goes on with the customer; resumed says whether it took it. 404 for a request that isn't this plugin's, or a member who isn't active; 403 NOT_ALLOWED for erxes support; 502 AGENT_RUN_FAILED when the plugin's setup fails, and the request keeps waiting",
    })
    .input(PluginAgentDecision)
    .output(PluginAgentDecided),
};
