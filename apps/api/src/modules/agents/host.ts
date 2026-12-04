import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Op } from '@earendil-works/chord/delta';
import {
  type AgentChange,
  configure,
  type ConversationId,
  type ConversationView,
  createRegistry,
  Harness,
  type InputSubmissionDraft,
  ROOT_CONVERSATION_ID,
} from '@earendil-works/pi-durable';
import { Repeater } from '@repeaterjs/repeater';
import { eq, sql } from 'drizzle-orm';
import { type Db, schema } from '@erxes/core-db';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { fixedWindow } from '~/http/rateLimit';
import { logger } from '~/logger';
import { liveHub, type LiveSignal } from '~/modules/live/hub';
import { type Agent, type AgentScope, madeAgentId, pluginAgentOf, READ_ONLY_SETUP } from './agent';
import { runEntries, shownBlocks } from './blocks';
import { handOffOf, modelOf, replyOf, runFailureText, type RunUsage, usageOf } from './runs';
import { openAgentStorage, StorageBusy } from './storage';

/** How long a conversation nothing uses or runs stays open on this server. */
const IDLE_MS = 60_000;

const log = logger.child({ component: 'agents' });

interface Running {
  harness: Harness;
  holds: number;
  idle?: NodeJS.Timeout;
}

const running = new Map<string, Promise<Running>>();

const agents = new Map<string, Agent>();

/** Makes an agent available by its name; the app registers each agent once at start. */
export const registerAgent = (agent: Agent) => {
  agents.set(agent.name, agent);
};

let madeAgents: ((id: string) => Agent) | undefined;

/** How agents admins make (`agent.<id>`) run; the app sets it once at start. */
export const registerMadeAgents = (make: (id: string) => Agent) => {
  madeAgents = make;
};

let pluginAgents: ((plugin: string, key: string) => Agent) | undefined;

/** How plugins' agents (`plugin.<plugin>.<key>`) run; the app sets it once at start. */
export const registerPluginAgents = (make: (plugin: string, key: string) => Agent) => {
  pluginAgents = make;
};

/**
 * A registered agent, one an admin made (`agent.<id>`), whose setup reads its row, or a plugin's
 * (`plugin.<plugin>.<key>`), whose setup asks the plugin.
 */
export const agentByName = (name: string) => {
  const id = madeAgentId(name);
  const plugin = pluginAgentOf(name);

  if (agents.has(name)) return agents.get(name);

  if (id !== null) return madeAgents?.(id);

  return plugin ? pluginAgents?.(plugin.plugin, plugin.key) : undefined;
};

export const agentNamed = (name: string) => {
  const agent = agentByName(name);

  if (!agent) throw new Error(`No agent is named ${name}`);

  return agent;
};

export const storageKeyOf = (agent: Agent, key: string) => `${agent.name}:${key}`;

const open = async (agent: Agent, scope: AgentScope, readOnly: boolean) => {
  const storageKey = storageKeyOf(agent, scope.key);
  const storage = await openAgentStorage(scope.orgId, storageKey, { readOnly });

  try {
    const setup = readOnly ? READ_ONLY_SETUP : await agent.setup(scope);
    const registry = createRegistry();

    for (const extension of setup.extensions) registry.install(extension);

    const harness = await Harness.open(
      storage,
      {
        models: setup.models,
        registry,
        readOnly,
        ...(setup.settings ? { settings: setup.settings } : {}),
        // Every conversation, subagents' too, caps a run's tool rounds; an agent's own `maxTurns` wins.
        conversationCreated: (tx, conversation) =>
          configure(tx, conversation.id, { maxTurns: config.agents.maxTurns }),
        onReport: (report) =>
          log.warn(
            { err: report.error, kind: report.kind, storageKey },
            'agents: the harness reported a failure',
          ),
      },
      BACKGROUND_CONTEXT,
    );

    if (!readOnly)
      await harness.root(BACKGROUND_CONTEXT, setup.agent ? { agent: setup.agent } : {});

    return harness;
  } catch (error) {
    await storage.close(BACKGROUND_CONTEXT).catch(() => undefined);
    throw error;
  }
};

const close = async (storageKey: string, entry: Running) => {
  running.delete(storageKey);
  await entry.harness.close(BACKGROUND_CONTEXT).catch((error: unknown) => {
    log.warn({ err: error, storageKey }, 'agents: could not close a conversation');
  });
};

const closeWhenIdle = (storageKey: string, entry: Running) => {
  clearTimeout(entry.idle);
  entry.idle = setTimeout(() => {
    const wake = entry.harness.wake();

    if (entry.holds > 0) return;

    // A sleep due later than the next check closes too: the recovery sweep opens it when it is due.
    if (wake.active || (wake.at !== undefined && wake.at < Date.now() + IDLE_MS))
      closeWhenIdle(storageKey, entry);
    else void close(storageKey, entry);
  }, IDLE_MS);
  entry.idle.unref();
};

const start = (agent: Agent, scope: AgentScope, storageKey: string) => {
  const started = open(agent, scope, false).then((harness) => {
    const entry: Running = { harness, holds: 0 };

    // A storage error or a lost lease ends the Harness; the next use opens it again.
    void harness.closed.finally(() => {
      clearTimeout(entry.idle);

      if (running.get(storageKey) === started) running.delete(storageKey);
    });

    return entry;
  });

  running.set(storageKey, started);
  started.catch(() => {
    if (running.get(storageKey) === started) running.delete(storageKey);
  });

  return started;
};

/** The conversation's Harness on this server, held until `release()`; rejects with `StorageBusy`. */
const hold = async (agent: Agent, scope: AgentScope) => {
  const storageKey = storageKeyOf(agent, scope.key);
  const entry = await (running.get(storageKey) ?? start(agent, scope, storageKey));

  entry.holds += 1;
  clearTimeout(entry.idle);

  return {
    harness: entry.harness,
    release: () => {
      entry.holds -= 1;

      if (entry.holds === 0) closeWhenIdle(storageKey, entry);
    },
  };
};

/**
 * Runs `fn` with the conversation's Harness on this server, opening it when no server runs it.
 * Rejects with `StorageBusy` while another server does. The Harness stays open while `fn` runs,
 * and closes once nothing uses or runs it for a minute.
 */
export const withHarness = async <T>(
  agent: Agent,
  scope: AgentScope,
  fn: (harness: Harness) => Promise<T>,
) => {
  const held = await hold(agent, scope);

  try {
    return await fn(held.harness);
  } finally {
    held.release();
  }
};

let runCount: ReturnType<typeof fixedWindow> | undefined;

/** Counts a run against the organisation's runs a minute across every server; 429 past the limit. */
const countRun = async (orgId: string) => {
  runCount ??= fixedWindow({ windowSeconds: 60, max: config.agents.runsPerMinute });

  const retryAfter = await runCount(`agent-runs:${orgId}`);

  if (retryAfter !== null) {
    throw fail(
      'TOO_MANY_REQUESTS',
      `The organisation started too many agent runs: try again in ${retryAfter} seconds`,
    );
  }
};

type Root = Awaited<ReturnType<Harness['root']>>;

/**
 * Opens the root conversation for a run, counted (`countRun`), applies `change` to its agent
 * and hands it to `use` while the Harness is open. Rejects with `StorageBusy` while another
 * server runs the conversation.
 */
const inRoot = async <T>(
  agent: Agent,
  scope: AgentScope,
  change: AgentChange | undefined,
  use: (root: Root) => Promise<T>,
) => {
  await countRun(scope.orgId);

  return withHarness(agent, scope, async (harness) => {
    const root = await harness.root(BACKGROUND_CONTEXT);

    if (change) await root.configure(change, BACKGROUND_CONTEXT);

    return use(root);
  });
};

/** Starts a run in the root conversation by submitting `input`; see `inRoot`. */
export const startRun = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
) => inRoot(agent, scope, change, (root) => root.submit(input, BACKGROUND_CONTEXT));

/**
 * Sends `input` to the root conversation (`inRoot`) and waits for the answer, with the model
 * that gave it and why it handed off; 502 `AGENT_RUN_FAILED` says why it gave none. `spent`
 * hears the tokens the run used, answered or not.
 */
export const askAgent = (
  agent: Agent,
  scope: AgentScope,
  input: InputSubmissionDraft,
  change?: AgentChange,
  spent?: (usage: RunUsage) => Promise<unknown>,
) =>
  inRoot(agent, scope, change, async (root) => {
    const submission = await root.submit(input, BACKGROUND_CONTEXT);
    const settled = await submission.wait(BACKGROUND_CONTEXT);
    const last = settled.status === 'done' ? settled.answer : undefined;
    const first = settled.type === 'input' ? settled.entry : undefined;
    const run = first === undefined ? [] : await runEntries(root, first, last);

    await spent?.(usageOf(run));

    if (settled.status !== 'done')
      throw fail('AGENT_RUN_FAILED', runFailureText(settled.reason, settled.detail));

    const answer = settled.type === 'input' ? replyOf(run, settled.answer) : '';

    if (!answer) {
      throw fail('AGENT_RUN_FAILED', 'It ended its turn without a word to the customer.');
    }

    return {
      answer,
      blocks: shownBlocks(run),
      model: modelOf(run) ?? '',
      handedOff: handOffOf(run)?.reason ?? null,
    };
  });

/** Reads a conversation as stored: a read-only Harness over what was committed, with no setup. */
const readView = async (agent: Agent, scope: AgentScope, conversationId: ConversationId) => {
  const harness = await open(agent, scope, true);

  try {
    const conversation = await harness.conversation(conversationId, BACKGROUND_CONTEXT);

    if (!conversation) return null;

    const watch = await conversation.watch(BACKGROUND_CONTEXT);

    await watch.stop();

    return watch.value;
  } finally {
    await harness.close(BACKGROUND_CONTEXT);
  }
};

/** A conversation as a browser follows it: the view, then the Chord operations of each change. */
export type AgentWatchEvent = { value: ConversationView } | { ops: readonly Op[] };

/**
 * The conversation as this server commits it, until the client leaves or the Harness closes. A
 * change waits until the client took the one before, so pi folds the changes made meanwhile.
 */
const followHere = (harness: Harness, conversationId: ConversationId, signal: AbortSignal) =>
  new Repeater<AgentWatchEvent>(async (push, stop) => {
    const conversation = await harness.conversation(conversationId, BACKGROUND_CONTEXT);

    if (!conversation) {
      stop();

      return;
    }

    const watch = await conversation.watch(BACKGROUND_CONTEXT);

    signal.addEventListener('abort', () => stop(), { once: true });
    void watch.closed.finally(() => stop());
    watch.start(async (call) => {
      if (call.kind === 'value') await push({ ops: call.ops });
    });
    await push({ value: watch.value });
    await stop;
    await watch.stop();
  });

/**
 * Follows one conversation. The server running it streams each change as it commits, until the
 * client leaves or the Harness closes. Another server, or one that can't set the agent up now,
 * sends what is stored, without setup, and ends; the client watches again a moment later.
 */
export async function* watchConversation(
  agent: Agent,
  scope: AgentScope,
  conversationId: ConversationId,
  signal: AbortSignal,
): AsyncGenerator<AgentWatchEvent> {
  const held = await hold(agent, scope).catch((error: unknown) => ({ error }));

  if ('error' in held) {
    const value = await readView(agent, scope, conversationId);

    if (value) yield { value };
    else if (!(held.error instanceof StorageBusy)) throw held.error;

    return;
  }

  try {
    yield* followHere(held.harness, conversationId, signal);
  } finally {
    held.release();
  }
}

const stopHere = async (storageKey: string) => {
  const started = running.get(storageKey);

  if (!started) return;

  const { harness } = await started;
  const conversation = await harness.conversation(ROOT_CONVERSATION_ID, BACKGROUND_CONTEXT);

  await conversation?.abort(BACKGROUND_CONTEXT);
};

/**
 * Stops the root conversation's run: here when this server runs it, else on the server that
 * does, once `client`'s transaction commits. What the run wrote stays.
 */
export const stopAgent = async (client: Db, agent: Agent, scope: AgentScope) => {
  const storageKey = storageKeyOf(agent, scope.key);

  if (running.has(storageKey)) {
    await stopHere(storageKey);

    return;
  }

  const signal = JSON.stringify({ o: scope.orgId, k: 'agent-stop', s: storageKey });

  await client.execute(sql`select pg_notify('core_live', ${signal})`);
};

liveHub.on('signal', (signal: LiveSignal) => {
  if (signal.k !== 'agent-stop') return;

  stopHere(signal.s).catch((error: unknown) => {
    log.warn({ err: error, storageKey: signal.s }, 'agents: could not stop a conversation');
  });
});

const STORAGE_TABLES = [
  schema.agentDurableMetadata,
  schema.agentRecordIds,
  schema.agentConversations,
  schema.agentEntries,
  schema.agentTasks,
  schema.agentSubmissions,
  schema.agentDocuments,
  schema.agentDocumentRevisions,
];

/**
 * Deletes everything `scope`'s storage holds, in `client`'s transaction, and closes it on this
 * server. A server that still runs it loses its lease at its next commit.
 */
export const removeAgent = async (client: Db, agent: Agent, scope: AgentScope) => {
  const storageKey = storageKeyOf(agent, scope.key);
  const entry = await running.get(storageKey)?.catch(() => null);

  if (entry) await close(storageKey, entry);

  await client.execute(sql`select set_config('pi.storage_key', ${storageKey}, true)`);
  await Promise.all(
    STORAGE_TABLES.map((table) => client.delete(table).where(eq(table.storageKey, storageKey))),
  );
};

/** Closes every conversation this server runs, at shutdown; their tasks resume elsewhere. */
export const closeAgents = () =>
  Promise.all(
    [...running.entries()].map(async ([storageKey, started]) =>
      close(storageKey, await started).catch(() => undefined),
    ),
  );
