import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { CORE_API_PREFIX, coreContract } from '@erxes/core-contract';
import { schema, withSystem } from '@erxes/core-db';
import { createORPCClient } from '@orpc/client';
import { OpenAPILink } from '@orpc/openapi-client/fetch';
import { once } from 'node:events';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { createApp } from '~/app';
import { config } from '~/config';
import { stopServing } from '~/lib/shutdown';
import { ASSISTANT_AGENT } from '~/modules/assistant/names';
import { openAgentStorage } from '~/modules/agents/storage';
import { chat, userMessage } from './assistantChat';
import { currentToken, useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0009';

const DOCKER_STOP_TIMEOUT_MS = 10_000;

const leaseOwner = async (storageKey: string) => {
  const [row] = await withSystem('test: read the lease', (tx) =>
    tx
      .select({ owner: schema.agentDurableMetadata.leaseOwner })
      .from(schema.agentDurableMetadata)
      .where(eq(schema.agentDurableMetadata.storageKey, storageKey)),
  );

  return row?.owner ?? null;
};

describe('shutting down', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('ends open watches and gives back the conversation lease inside Docker’s stop timeout', async () => {
    model.script(() => ({ text: 'Hello there.' }));

    const { threadId } = await chat(t.owner(), {
      message: userMessage('Hello'),
      model: 'kimi-k3',
    });

    const server = createApp().listen(0);

    await once(server, 'listening');

    const address = server.address();

    if (address === null || typeof address === 'string') throw new Error('No TCP port');

    const token = await currentToken(t.ids.owner, t.ids.org);

    const api: CoreClient = createORPCClient(
      new OpenAPILink(coreContract, {
        url: `http://127.0.0.1:${address.port}${CORE_API_PREFIX}`,
        headers: { authorization: `Bearer ${token}` },
      }),
    );

    const events = await api.assistant.watch({ id: threadId });
    const first = await events.next();
    const storageKey = `${ASSISTANT_AGENT}:${threadId}`;

    expect(first.done).toBe(false);
    expect(await leaseOwner(storageKey)).not.toBeNull();

    const started = Date.now();

    const ended = (async () => {
      let next = await events.next();

      while (!next.done) next = await events.next();
    })();

    await stopServing(server);
    await ended;

    expect(Date.now() - started).toBeLessThan(DOCKER_STOP_TIMEOUT_MS / 2);
    expect(await leaseOwner(storageKey)).toBeNull();

    const next = await openAgentStorage(t.ids.org, storageKey);

    await next.close(BACKGROUND_CONTEXT);
  });
});
