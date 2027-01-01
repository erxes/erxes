import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  configure,
  createRegistry,
  Harness,
  ROOT_CONVERSATION_ID,
} from '@earendil-works/pi-durable';
import { eq, sql } from 'drizzle-orm';
import { setTimeout as sleep } from 'node:timers/promises';
import { type Db, schema, withOrg } from '@erxes/core-db';
import { config } from '~/config';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { liveHub, type LiveSignal } from '~/modules/live/hub';
import { type Agent, type AgentScope, READ_ONLY_SETUP } from './agent';
import { openAgentStorage, StorageBusy } from './storage';
import { usageHook } from './usage';
import { discardWorkspaceFiles } from './workspace/workspaceDoc';

/** How long a conversation nothing uses or runs stays open on this server. */
const IDLE_MS = 60_000;

const log = logger.child({ component: 'agents' });

interface Running {
  harness: Harness;
  holds: number;
  watchers: number;
  idle?: NodeJS.Timeout;
  stale?: boolean;
  closing?: Promise<void>;
  shouldReopen?: () => Promise<boolean>;
}

const running = new Map<string, Promise<Running>>();

export const storageKeyOf = (agent: Agent, key: string) => `${agent.name}:${key}`;

export const open = async (agent: Agent, scope: AgentScope, readOnly: boolean) => {
  const storageKey = storageKeyOf(agent, scope.key);
  const storage = await openAgentStorage(scope.orgId, storageKey, { readOnly });

  try {
    const served = readOnly ? null : await agent.setup(scope);
    const setup = served ?? READ_ONLY_SETUP;
    const registry = createRegistry();
    const { maxTurns } = config.agents;

    const usage = served && usageHook(scope, served.usedBy);

    setup.extensions.forEach((extension, index) => {
      registry.install(
        usage && index === 0
          ? { ...extension, hooks: [...(extension.hooks ?? []), usage] }
          : extension,
      );
    });

    const harness = await Harness.open(
      storage,
      {
        models: setup.models,
        registry,
        readOnly,
        ...(setup.settings ? { settings: setup.settings } : {}),
        conversationCreated: async (tx, conversation) => {
          if (maxTurns !== undefined) await configure(tx, conversation.id, { maxTurns });
        },
        onReport: (report) =>
          log.warn(
            { err: report.error, kind: report.kind, storageKey },
            'agents: the harness reported a failure',
          ),
      },
      BACKGROUND_CONTEXT,
    );

    if (!readOnly) {
      const root = await harness.root(
        BACKGROUND_CONTEXT,
        setup.agent ? { agent: setup.agent } : {},
      );

      const current = await root.agent(BACKGROUND_CONTEXT);

      if (
        maxTurns === undefined &&
        setup.agent?.maxTurns === undefined &&
        current.maxTurns !== undefined
      )
        await root.configure({ maxTurns: null }, BACKGROUND_CONTEXT);
    }

    return { harness, shouldReopen: setup.shouldReopen };
  } catch (error) {
    await storage.close(BACKGROUND_CONTEXT).catch(() => undefined);
    throw error;
  }
};

const closeHarness = (storageKey: string, harness: Harness) =>
  harness.close(BACKGROUND_CONTEXT).catch((error: unknown) => {
    log.warn({ err: error, storageKey }, 'agents: could not close a conversation');
  });

const close = (storageKey: string, entry: Running) => {
  if (!entry.closing) {
    running.delete(storageKey);
    clearTimeout(entry.idle);
    entry.closing = closeHarness(storageKey, entry.harness);
  }

  return entry.closing;
};

const wakeOf = (storageKey: string, entry: Running) => {
  if (entry.closing) return null;

  try {
    return entry.harness.wake();
  } catch (error) {
    log.debug({ err: error, storageKey }, 'agents: harness already closed during wake check');
    entry.closing ??= Promise.resolve();

    return null;
  }
};

const closeWhenIdle = (storageKey: string, entry: Running) => {
  clearTimeout(entry.idle);
  entry.idle = setTimeout(() => {
    if (entry.closing || entry.holds > 0 || entry.watchers > 0) return;

    const wake = wakeOf(storageKey, entry);

    if (!wake) return;

    // A sleep due later than the next check closes too: the recovery sweep opens it when it is due.
    if (wake.active || (wake.at !== undefined && wake.at < Date.now() + IDLE_MS))
      closeWhenIdle(storageKey, entry);
    else void close(storageKey, entry);
  }, IDLE_MS);
  entry.idle.unref();
};

const start = (agent: Agent, scope: AgentScope, storageKey: string) => {
  const started = open(agent, scope, false).then(({ harness, shouldReopen }) => {
    const entry: Running = {
      harness,
      holds: 0,
      watchers: 0,
      ...(shouldReopen ? { shouldReopen } : {}),
    };

    // A storage error or a lost lease ends the Harness; the next use opens it again.
    void harness.closed.finally(() => {
      entry.closing ??= Promise.resolve();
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

const inUse = (storageKey: string, entry: Running) =>
  entry.holds > 0 || Boolean(wakeOf(storageKey, entry)?.active);

const current = async (agent: Agent, scope: AgentScope, storageKey: string): Promise<Running> => {
  const entry = await (running.get(storageKey) ?? start(agent, scope, storageKey));

  if (entry.closing) {
    await entry.closing;

    return current(agent, scope, storageKey);
  }

  if (inUse(storageKey, entry)) return entry;

  const reopen = !entry.stale && !entry.closing && Boolean(await entry.shouldReopen?.());

  if (entry.closing) {
    await close(storageKey, entry);

    return current(agent, scope, storageKey);
  }

  if (!entry.stale && !reopen) return entry;

  entry.stale = true;

  if (inUse(storageKey, entry)) return entry;

  await close(storageKey, entry);

  return current(agent, scope, storageKey);
};

const settle = (storageKey: string, entry: Running) => {
  if (entry.closing || entry.holds > 0) return;

  const wake = wakeOf(storageKey, entry);

  if (!wake) return;

  if (entry.stale && !wake.active) void close(storageKey, entry);
  else if (entry.watchers === 0) closeWhenIdle(storageKey, entry);
};

const hold = (storageKey: string, entry: Running, kind: 'holds' | 'watchers') => {
  entry[kind] += 1;
  clearTimeout(entry.idle);

  return {
    harness: entry.harness,
    release: () => {
      entry[kind] -= 1;
      settle(storageKey, entry);
    },
  };
};

/** The conversation's Harness on this server, held until `release()`; rejects with `StorageBusy`. */
const acquire = async (agent: Agent, scope: AgentScope, kind: 'holds' | 'watchers') => {
  const storageKey = storageKeyOf(agent, scope.key);
  const entry = await current(agent, scope, storageKey);

  if (entry.closing) {
    await entry.closing;

    return acquire(agent, scope, kind);
  }

  return hold(storageKey, entry, kind);
};

export const holdHere = async (agent: Agent, scope: AgentScope) => {
  const storageKey = storageKeyOf(agent, scope.key);
  const entry = await running.get(storageKey)?.catch(() => null);

  return entry && !entry.closing ? hold(storageKey, entry, 'holds') : null;
};

/**
 * Holds the Harness for a client following the conversation: it stays open, but a reopen still
 * closes it, which ends the watch.
 */
export const watchHold = (agent: Agent, scope: AgentScope) => acquire(agent, scope, 'watchers');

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
  const held = await acquire(agent, scope, 'holds');

  try {
    return await fn(held.harness);
  } finally {
    held.release();
  }
};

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

const evictHere = (prefixes: readonly string[]) =>
  Promise.all(
    [...running.entries()]
      .filter(([storageKey]) => prefixes.some((prefix) => storageKey.startsWith(prefix)))
      .map(async ([storageKey, started]) => {
        const entry = await started.catch(() => null);

        if (!entry || entry.closing) return;

        entry.stale = true;

        if (!inUse(storageKey, entry)) await close(storageKey, entry);
      }),
  );

const evictLogged = (prefixes: readonly string[]) =>
  evictHere(prefixes).catch((error: unknown) => {
    log.warn({ err: error, prefixes }, 'agents: could not close conversations');
  });

const EVICT_CHUNK = 100;

export const evictConversations = async (client: Db, orgId: string, prefixes: string[]) => {
  await evictHere(prefixes);

  const chunks = Array.from({ length: Math.ceil(prefixes.length / EVICT_CHUNK) }, (_, index) =>
    prefixes.slice(index * EVICT_CHUNK, (index + 1) * EVICT_CHUNK),
  );

  await inOrder(chunks, (chunk) => {
    const signal = JSON.stringify({ o: orgId, k: 'agent-evict', s: chunk });

    return client.execute(sql`select pg_notify('core_live', ${signal})`);
  });
};

liveHub.on('resync', () => void evictLogged(['']));

liveHub.on('signal', (signal: LiveSignal) => {
  if (signal.k === 'agent-evict') {
    void evictLogged(signal.s);

    return;
  }

  if (signal.k !== 'agent-stop') return;

  stopHere(signal.s).catch((error: unknown) => {
    log.warn({ err: error, storageKey: signal.s }, 'agents: could not stop a conversation');
  });
});

/** How often a conversation another server has is asked for again. */
const ELSEWHERE_MS = 1000;

/**
 * Runs `work` once this server may have the conversation: another that has it open lets go when
 * nothing runs there. Gives up with `StorageBusy` after ten minutes, the longest a run is waited for.
 */
export const whenFree = async <T>(
  agent: Agent,
  { orgId, key }: AgentScope,
  work: () => Promise<T>,
  until = Date.now() + 600_000,
): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof StorageBusy) || Date.now() > until) throw error;
  }

  await withOrg(orgId, (tx) => evictConversations(tx, orgId, [storageKeyOf(agent, key)]));
  await sleep(ELSEWHERE_MS);

  return whenFree(agent, { orgId, key }, work, until);
};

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
 * Deletes everything `scope`'s storage holds, in `client`'s transaction, discards its workspace
 * files and closes it on this server. A server that still runs it loses its lease at its next commit.
 */
export const removeAgent = async (client: Db, agent: Agent, scope: AgentScope) => {
  const storageKey = storageKeyOf(agent, scope.key);
  const entry = await running.get(storageKey)?.catch(() => null);

  if (entry) await close(storageKey, entry);

  // After the writer is closed, so a file it was saving is in the manifest by now.
  await discardWorkspaceFiles(client, storageKey);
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
