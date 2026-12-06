import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { applyImmutable } from '@earendil-works/chord/delta';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { createModels } from '@earendil-works/pi-ai/models';
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxToolCall,
} from '@earendil-works/pi-ai/providers/faux';
import {
  type ConversationView,
  createRegistry,
  defineExtension,
  Harness,
  ROOT_CONVERSATION_ID,
} from '@earendil-works/pi-durable';
import { newId, schema, withSystem } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import type { Agent, AgentScope } from '~/modules/agents/agent';
import { startRun } from '~/modules/agents/agentRun';
import { closeAgents, withHarness } from '~/modules/agents/host';
import { registerAgent } from '~/modules/agents/names';
import { recoverAgents } from '~/modules/agents/recovery';
import { watchConversation } from '~/modules/agents/watch';
import { openAgentStorage } from '~/modules/agents/storage';
import { agentTool } from '~/modules/agents/tool';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const faux = fauxProvider();
const models = createModels();

models.setProvider(faux.provider);

const model = { provider: faux.provider.id, modelId: faux.getModel().id };

const ping = agentTool({
  name: 'ping',
  description: 'Answers pong.',
  input: z.object({}),
  execute: () => 'pong',
});

const agent: Agent = {
  name: 'probe',
  setup: async () => ({
    models,
    extensions: [defineExtension({ name: 'probe', tools: [ping] })],
    usedBy: { source: 'plugin_agent', plugin: 'probe', agentKey: 'probe', userId: null },
    // A request a restart cut off counts as a failed attempt; retry it at once.
    settings: { retry: { baseDelayMs: 1 } },
    agent: { model },
  }),
};

const capped: Agent = {
  name: 'capped',
  setup: async (scope) => ({ ...(await agent.setup(scope)), agent: { model, maxTurns: 3 } }),
};

for (const registered of [agent, capped]) registerAgent(registered);

const pings = (rounds: number) => [
  ...Array.from({ length: rounds }, () =>
    fauxAssistantMessage(fauxToolCall('ping', {}), { stopReason: 'toolUse' }),
  ),
  fauxAssistantMessage('Done.'),
];

const answered = (view: ConversationView | undefined) =>
  JSON.stringify(view?.entries ?? []).includes('Ulaanbaatar');

/** How the newest run without an answer ended (`pi.live.runFailure`). */
const failure = (view: ConversationView | undefined) =>
  z
    .object({ runFailure: z.object({ reason: z.string(), detail: z.string() }) })
    .safeParse(view?.docs['pi.live']).data?.runFailure;

/** The conversation as a watcher sees it, until `done` holds for the view. */
const watchUntil = async (
  scope: AgentScope,
  conversationId: Parameters<typeof watchConversation>[2],
  done: (view: ConversationView | undefined) => boolean,
  watched: Agent = agent,
) => {
  let view: ConversationView | undefined;

  for await (const event of watchConversation(
    watched,
    scope,
    conversationId,
    new AbortController().signal,
  )) {
    view = 'value' in event ? event.value : applyImmutable(view, event.ops);

    if (done(view)) break;
  }

  return view;
};

const ask = async (scope: AgentScope, content: string, answer: string) => {
  faux.setResponses([fauxAssistantMessage(answer)]);

  const submission = await startRun(agent, scope, { type: 'input', content });

  return (await submission.wait(BACKGROUND_CONTEXT)).status;
};

const { agentDurableMetadata: metadata } = schema;

const leaseOf = async (scope: AgentScope) => {
  const [row] = await withSystem('test: read the lease', (tx) =>
    tx
      .select({ owner: metadata.leaseOwner, until: metadata.leaseUntil })
      .from(metadata)
      .where(eq(metadata.storageKey, `probe:${scope.key}`)),
  );

  return { owner: row?.owner, until: row?.until?.getTime() ?? 0 };
};

const leaseUntil = (scope: AgentScope, until: Date) =>
  withSystem('test: move the lease', (tx) =>
    tx
      .update(metadata)
      .set({ leaseUntil: until })
      .where(eq(metadata.storageKey, `probe:${scope.key}`)),
  );

const sawParis = (view: ConversationView | undefined) =>
  JSON.stringify(view?.entries ?? []).includes('Paris');

describe('agent host', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  afterAll(closeAgents);

  it('runs a reply and streams it to a watcher as it commits', async () => {
    const scope = { orgId: t.ids.org, key: newId() };

    faux.setResponses([fauxAssistantMessage('The capital is Ulaanbaatar.')]);

    const rootId = await withHarness(agent, scope, async (harness) => {
      const root = await harness.root(BACKGROUND_CONTEXT);

      await root.submit({ type: 'input', content: 'Capital of Mongolia?' }, BACKGROUND_CONTEXT);

      return root.id;
    });

    expect(answered(await watchUntil(scope, rootId, answered))).toBe(true);
  });

  it('resumes a run a crash cut off once its lease runs out', async () => {
    const scope = { orgId: t.ids.org, key: newId() };
    const storageKey = `probe:${scope.key}`;

    const crashed = await Harness.open(
      await openAgentStorage(scope.orgId, storageKey),
      { models, registry: createRegistry() },
      BACKGROUND_CONTEXT,
    );

    const late: { answer?: (message: AssistantMessage) => void } = {};

    const asked = new Promise<void>((resolve) => {
      faux.setResponses([
        () => {
          resolve();

          return new Promise<AssistantMessage>((answer) => {
            late.answer = answer;
          });
        },
        fauxAssistantMessage('The capital is Ulaanbaatar.'),
      ]);
    });

    const root = await crashed.root(BACKGROUND_CONTEXT, { agent: { model } });

    await root.submit({ type: 'input', content: 'Capital?' }, BACKGROUND_CONTEXT);
    await asked;

    // The server dies while the model answers: its lease runs out with the run unfinished.
    await leaseUntil(scope, new Date(Date.now() - 1000));

    expect(await recoverAgents()).toContain(storageKey);
    expect(answered(await watchUntil(scope, root.id, answered))).toBe(true);

    late.answer?.(fauxAssistantMessage('Too late.'));
    await crashed.close(BACKGROUND_CONTEXT);
  });

  it('runs past 30 tool rounds to an answer when no turn limit is set', async () => {
    const scope = { orgId: t.ids.org, key: newId() };

    faux.setResponses(pings(35));

    const submission = await startRun(agent, scope, { type: 'input', content: 'Ping 35 times.' });

    expect((await submission.wait(BACKGROUND_CONTEXT)).status).toBe('done');
  });

  it('clears the turn limit a conversation stored before, so its next long run finishes', async () => {
    const scope = { orgId: t.ids.org, key: newId() };

    const before = await Harness.open(
      await openAgentStorage(scope.orgId, `probe:${scope.key}`),
      { models, registry: createRegistry() },
      BACKGROUND_CONTEXT,
    );

    const stored = await before.root(BACKGROUND_CONTEXT, { agent: { model, maxTurns: 30 } });

    expect((await stored.agent(BACKGROUND_CONTEXT)).maxTurns).toBe(30);
    await before.close(BACKGROUND_CONTEXT);

    faux.setResponses(pings(35));

    const submission = await startRun(agent, scope, { type: 'input', content: 'Ping 35 times.' });

    expect((await submission.wait(BACKGROUND_CONTEXT)).status).toBe('done');
  });

  it("ends a run that reaches an agent's own turn limit with a failure", async () => {
    const scope = { orgId: t.ids.org, key: newId() };

    faux.setResponses(pings(4));

    const submission = await startRun(capped, scope, { type: 'input', content: 'Ping forever.' });
    const settled = await submission.wait(BACKGROUND_CONTEXT);
    const view = await watchUntil(scope, settled.conversationId, (seen) => !!failure(seen), capped);

    expect(settled.status).toBe('unanswered');
    expect(failure(view)).toEqual({ reason: 'turn_limit', detail: '3 turns' });
  });

  it('shows what another server committed, and ends', async () => {
    const scope = { orgId: t.ids.org, key: newId() };
    const storage = await openAgentStorage(scope.orgId, `probe:${scope.key}`);

    const other = await Harness.open(
      storage,
      { models, registry: createRegistry() },
      BACKGROUND_CONTEXT,
    );

    faux.setResponses([fauxAssistantMessage('The capital is Ulaanbaatar.')]);

    const root = await other.root(BACKGROUND_CONTEXT, { agent: { model } });

    const submission = await root.submit(
      { type: 'input', content: 'Capital?' },
      BACKGROUND_CONTEXT,
    );

    await submission.wait(BACKGROUND_CONTEXT);

    const events = [];

    for await (const event of watchConversation(
      agent,
      scope,
      root.id,
      new AbortController().signal,
    ))
      events.push(event);

    await other.close(BACKGROUND_CONTEXT);

    expect(events).toHaveLength(1);
    expect(answered(events[0] && 'value' in events[0] ? events[0].value : undefined)).toBe(true);
  });

  it('keeps the lease of a watched conversation that sits idle, so the next message runs', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

    const scope = { orgId: t.ids.org, key: newId() };

    try {
      expect(await ask(scope, 'Capital of Mongolia?', 'Ulaanbaatar.')).toBe('done');

      const watched = watchUntil(scope, ROOT_CONVERSATION_ID, sawParis);
      const nearlyIdle = Date.now() + 2000;

      await leaseUntil(scope, new Date(nearlyIdle));
      await vi.advanceTimersByTimeAsync(100_000);
      await expect
        .poll(async () => (await leaseOf(scope)).until)
        .toBeGreaterThan(nearlyIdle + 30_000);
      await new Promise((resolve) => setTimeout(resolve, 2500));

      expect(await ask(scope, 'Capital of France?', 'Paris.')).toBe('done');
      expect(sawParis(await watched)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs the next message of a watched conversation whose lease ran out while no other server took it', async () => {
    const scope = { orgId: t.ids.org, key: newId() };

    expect(await ask(scope, 'Capital of Mongolia?', 'Ulaanbaatar.')).toBe('done');

    const watched = watchUntil(scope, ROOT_CONVERSATION_ID, sawParis);
    const { owner } = await leaseOf(scope);

    await leaseUntil(scope, new Date(Date.now() - 1000));

    expect(await ask(scope, 'Capital of France?', 'Paris.')).toBe('done');
    expect(sawParis(await watched)).toBe(true);
    expect((await leaseOf(scope)).owner).toBe(owner);
    expect((await leaseOf(scope)).until).toBeGreaterThan(Date.now());
  });
});
