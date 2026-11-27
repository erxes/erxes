import type { ConversationView } from '@earendil-works/pi-durable';
import { outOfAiCredits } from '@erxes/core-contract';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { fakeModel } from './fakeModel';
import { useTwoOrgs } from './support';

const PLATFORM_TOKEN = 'erxes-io-platform-token-for-tests-0001';

const BUY_URL = 'https://erxes.io/organizations/acme/credits';

const gatewayKey = async (orgId: string) => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(PLATFORM_TOKEN),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`erxes-ai:${orgId}`),
  );

  return `ai_${orgId}.${Buffer.from(signature).toString('base64url')}`;
};

const runFailureOf = (view: ConversationView) =>
  z
    .object({ runFailure: z.object({ reason: z.string(), detail: z.string() }) })
    .safeParse(view.docs['pi.live']).data?.runFailure;

describe('erxes AI, the provider a SaaS workspace runs on without a key', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let gateway: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    gateway = await fakeModel(await gatewayKey(t.ids.org));
    gateway.models(['anthropic/claude-sonnet-5.5', 'openai/gpt-5.6', 'openai/text-embedding-3']);
    Object.assign(config.assistant.endpoints, { erxes: gateway.url });
    Object.assign(config.saas, { enabled: true, platformToken: PLATFORM_TOKEN });
  });

  afterAll(async () => {
    Object.assign(config.saas, { enabled: false, platformToken: undefined });
    await gateway.close();
  });

  it('offers erxes AI first, lists its models and answers with the key derived for the workspace', async () => {
    expect((await t.member().assistant.providers({})).data).toEqual([{ provider: 'erxes' }]);

    const [listed] = (await t.member().assistant.models({})).data;

    expect(listed).toMatchObject({ provider: 'erxes', error: null });
    expect(listed?.models.map((model) => model.id)).toEqual([
      'anthropic/claude-sonnet-5.5',
      'openai/gpt-5.6',
    ]);

    gateway.script(() => ({ text: 'Hello from erxes AI' }));

    const { view } = await chat(t.member(), { message: userMessage('Hi') });

    expect(textOf(view)).toBe('Hello from erxes AI');
    expect(gateway.chats().at(-1)?.model).toBe('anthropic/claude-sonnet-5.5');

    const [elsewhere] = (await t.other().assistant.models({})).data;

    expect(elsewhere).toMatchObject({ provider: 'erxes', models: [] });
    expect(elsewhere?.error).toContain('erxes AI did not accept this workspace (401)');
  });

  it('says the workspace is out of credits, with where to buy them, when the gateway answers 402', async () => {
    gateway.script(() => ({
      status: 402,
      error: 'Out of AI credits',
      details: { type: 'insufficient_credits', code: 'insufficient_credits', buy_url: BUY_URL },
    }));

    const { view } = await chat(t.member(), { message: userMessage('Summarize our week') });
    const failure = runFailureOf(view);

    expect(failure?.reason).toBe('model_error');
    expect(outOfAiCredits(failure?.detail ?? '')).toEqual({ buyUrl: BUY_URL });

    const { id } = await t.owner().agents.create({
      name: 'Greeter',
      instructions: 'Greet people.',
      access: { areas: { products: 'read' } },
    });

    await expect(t.owner().agents.try({ id, text: 'Hi', restart: true })).rejects.toThrow(
      `Out of AI credits. Buy credits at ${BUY_URL}`,
    );
  });

  it('is not offered on a self-hosted server', async () => {
    config.saas.enabled = false;

    try {
      expect((await t.member().assistant.providers({})).data).toEqual([]);
      expect((await t.member().assistant.models({})).data).toEqual([]);
    } finally {
      config.saas.enabled = true;
    }
  });
});
