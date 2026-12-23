import type { ConversationView } from '@earendil-works/pi-durable';
import { outOfAiCredits } from '@erxes/core-contract';
import { users } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, textOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { useErxesGateway } from './erxesGateway';
import { connectProvider, fakeModel } from './fakeModel';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const OWN_KEY = 'own-openai-key-for-tests-0001';

const BUY_URL = 'https://erxes.io/organizations/acme/credits';

const runFailureOf = (view: ConversationView) =>
  z
    .object({ runFailure: z.object({ reason: z.string(), detail: z.string() }) })
    .safeParse(view.docs['pi.live']).data?.runFailure;

describe('Erxes AI, the provider a SaaS workspace runs on without a key', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const served = useErxesGateway(t, [
    'anthropic/claude-sonnet-5.5',
    'openai/gpt-5.6',
    'openai/text-embedding-3',
  ]);

  let gateway: ReturnType<typeof served>;

  beforeAll(async () => {
    gateway = served();

    await adminDb().update(users).set({ fullName: 'Saraa Bat' }).where(eq(users.id, t.ids.member));
    await adminDb()
      .update(users)
      .set({ firstName: 'Bold', lastName: 'Dorj' })
      .where(eq(users.id, t.ids.owner));
  });

  it("signs each member's chat with the workspace, that member and what ran", async () => {
    gateway.script(() => ({ text: 'Hello member' }));

    const asMember = await chat(t.member(), { message: userMessage('Hi') });

    expect(textOf(asMember.view)).toBe('Hello member');
    expect(gateway.lastActor()).toEqual({
      u: t.ids.member,
      e: 'member@acme.mn',
      n: 'Saraa Bat',
      s: 'assistant',
    });

    gateway.script(() => ({ text: 'Hello owner' }));

    const asOwner = await chat(t.owner(), { message: userMessage('Hi') });

    expect(textOf(asOwner.view)).toBe('Hello owner');
    expect(gateway.lastActor()).toEqual({
      u: t.ids.owner,
      e: 'owner@acme.mn',
      n: 'Bold Dorj',
      s: 'assistant',
    });
  });

  it('signs each reply in a chat the team shares for the member it answers', async () => {
    gateway.script(() => ({ text: 'Noted.' }));

    const reporter = await teamAgent(t.owner(), 'Reporter');

    const { threadId } = await chat(t.owner(), {
      actsAs: reporter.userId,
      message: userMessage('Hi'),
    });

    const ran = { s: 'agent', a: reporter.id, an: 'Reporter' };

    expect(gateway.lastActor()).toMatchObject({ ...ran, u: t.ids.owner });

    await chat(t.member(), { threadId, message: userMessage('And me?') });
    expect(gateway.lastActor()).toMatchObject({ ...ran, u: t.ids.member });

    await chat(t.owner(), { threadId, message: userMessage('Me again') });
    expect(gateway.lastActor()).toMatchObject({ ...ran, u: t.ids.owner });
  });

  it('signs an agent run with the workspace and that agent, never the admin who tries it', async () => {
    gateway.script(() => ({ text: 'Hello visitor' }));

    const { id } = await t.owner().agents.create({
      name: 'Front desk',
      instructions: 'Greet people.',
      access: { areas: { products: 'read' } },
    });

    await expect(t.owner().agents.try({ id, text: 'Hi', restart: true })).resolves.toMatchObject({
      answer: 'Hello visitor',
    });
    expect(gateway.lastActor()).toEqual({ s: 'agent', a: id, an: 'Front desk' });
  });

  it('offers Erxes AI first, lists its models and answers with the key derived for the workspace', async () => {
    expect((await t.member().assistant.providers({})).data).toEqual([
      { provider: 'erxes', label: 'Erxes AI' },
    ]);

    const [listed] = (await t.member().assistant.models({})).data;

    expect(listed).toMatchObject({ provider: 'erxes', error: null });
    expect(listed?.models.map((model) => model.id)).toEqual([
      'anthropic/claude-sonnet-5.5',
      'openai/gpt-5.6',
    ]);

    gateway.script(() => ({ text: 'Hello from Erxes AI' }));

    const { view } = await chat(t.member(), { message: userMessage('Hi') });

    expect(textOf(view)).toBe('Hello from Erxes AI');
    expect(gateway.chats().at(-1)?.model).toBe('anthropic/claude-sonnet-5.5');

    const [elsewhere] = (await t.other().assistant.models({})).data;

    expect(elsewhere).toMatchObject({ provider: 'erxes', models: [] });
    expect(elsewhere?.error).toContain('Erxes AI did not accept this workspace (401)');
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

  it('signs no platform key on a self-hosted server, where Erxes AI runs on a connected API key', async () => {
    config.saas.enabled = false;

    try {
      expect((await t.member().assistant.providers({})).data).toEqual([]);
      expect((await t.member().assistant.models({})).data).toEqual([]);
    } finally {
      config.saas.enabled = true;
    }
  });

  it("is the only provider on SaaS, where the organisation's own keys stay unused", async () => {
    const own = await fakeModel(OWN_KEY);

    Object.assign(config.assistant.endpoints, { openai: own.url });

    const owner = t.owner();

    const aiTiles = async () =>
      (await owner.integrations.list()).data.flatMap((tile) =>
        tile.category === 'ai' ? [tile.key] : [],
      );

    try {
      config.saas.enabled = false;

      const connection = await connectProvider(owner, OWN_KEY, 'openai');

      await owner.assistant.updateSettings({ defaultProvider: 'openai', defaultModel: 'gpt-5.6' });

      const { id } = await owner.agents.create({
        name: 'Own key',
        instructions: 'Answer.',
        provider: 'openai',
        model: 'gpt-5.6',
        access: { areas: { products: 'read' } },
      });

      config.saas.enabled = true;

      expect((await t.member().assistant.providers({})).data).toEqual([
        { provider: 'erxes', label: 'Erxes AI' },
      ]);
      expect((await t.member().assistant.models({})).data.map((entry) => entry.provider)).toEqual([
        'erxes',
      ]);
      expect(await owner.assistant.settings({})).toMatchObject({
        defaultProvider: null,
        defaultModel: null,
      });
      expect((await owner.agents.get({ id })).runsOn).toEqual({
        provider: 'erxes',
        model: 'anthropic/claude-sonnet-5.5',
      });
      expect(await aiTiles()).toEqual(['erxes']);

      await expect(connectProvider(owner, OWN_KEY, 'openai', 'OpenAI again')).rejects.toMatchObject(
        { status: 402, code: 'NOT_IN_PLAN' },
      );
      await expect(
        owner.integrations.update({ key: 'openai', id: connection.id, keys: { apiKey: OWN_KEY } }),
      ).rejects.toMatchObject({ status: 402, code: 'NOT_IN_PLAN' });
      await expect(owner.automations.decisionModels({ provider: 'openai' })).rejects.toMatchObject({
        status: 402,
        code: 'NOT_IN_PLAN',
      });
      await expect(
        owner.assistant.updateSettings({ defaultProvider: 'openai', defaultModel: 'gpt-5.6' }),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

      await expect(
        t.member().assistant.send({
          message: userMessage('Hi'),
          provider: 'openai',
          model: 'gpt-5.6',
        }),
      ).rejects.toMatchObject({ status: 400, code: 'ASSISTANT_NO_CONNECTION' });

      gateway.script(() => ({ text: 'Hello from Erxes AI' }));

      const { view } = await chat(t.member(), { message: userMessage('Hi') });

      expect(textOf(view)).toBe('Hello from Erxes AI');
      expect(gateway.chats().at(-1)?.model).toBe('anthropic/claude-sonnet-5.5');
      expect(own.chats()).toEqual([]);

      config.saas.enabled = false;

      expect((await t.member().assistant.providers({})).data).toEqual([
        { provider: 'openai', label: 'OpenAI' },
      ]);
      expect(await owner.assistant.settings({})).toMatchObject({
        defaultProvider: 'openai',
        defaultModel: 'gpt-5.6',
      });
      expect(await aiTiles()).toContain('openai');
    } finally {
      config.saas.enabled = true;
      await own.close();
    }
  });

  it('saves an agent kept on an own-key provider on SaaS, and lets no agent pick one', async () => {
    const own = await fakeModel(OWN_KEY);

    Object.assign(config.assistant.endpoints, { openai: own.url });

    const owner = t.owner();

    try {
      config.saas.enabled = false;

      await connectProvider(owner, OWN_KEY, 'openai', 'OpenAI for agents');

      const kept = await owner.agents.create({
        name: 'Kept on OpenAI',
        instructions: 'Answer.',
        provider: 'openai',
        model: 'gpt-5.6',
        access: { areas: { products: 'read' } },
      });

      const plain = await owner.agents.create({
        name: 'On the default',
        instructions: 'Answer.',
        access: { areas: { products: 'read' } },
      });

      config.saas.enabled = true;

      const { provider, model, portalId, web, inTeam } = kept;

      await expect(
        owner.agents.update({
          id: kept.id,
          name: 'Renamed on SaaS',
          instructions: 'Answer briefly.',
          provider,
          model,
          portalId,
          web,
          inTeam,
        }),
      ).resolves.toMatchObject({ name: 'Renamed on SaaS', provider: 'openai', model: 'gpt-5.6' });
      expect((await owner.agents.get({ id: kept.id })).runsOn).toEqual({
        provider: 'erxes',
        model: 'anthropic/claude-sonnet-5.5',
      });

      await expect(
        owner.agents.update({ id: plain.id, provider: 'openai', model: 'gpt-5.6' }),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

      config.saas.enabled = false;

      expect(await owner.agents.get({ id: kept.id })).toMatchObject({
        provider: 'openai',
        model: 'gpt-5.6',
        runsOn: { provider: 'openai', model: 'gpt-5.6' },
      });
    } finally {
      config.saas.enabled = true;
      await own.close();
    }
  });

  it('keeps own-key AI connections out of every integration read on SaaS, and lists them self-hosted', async () => {
    const own = await fakeModel(OWN_KEY);

    Object.assign(config.assistant.endpoints, { openai: own.url });

    const owner = t.owner();

    const connectionIds = async (key?: 'openai') =>
      (await owner.integrations.connections(key ? { key } : {})).data.map(
        (connection) => connection.id,
      );

    const notInPlan = { status: 402, code: 'NOT_IN_PLAN' };

    try {
      config.saas.enabled = false;

      const { id } = await connectProvider(owner, OWN_KEY, 'openai', 'OpenAI listed');

      expect(await connectionIds('openai')).toContain(id);
      expect(await connectionIds()).toContain(id);
      expect((await owner.integrations.subscriptions({ key: 'openai' })).data).toEqual([]);

      config.saas.enabled = true;

      expect(await connectionIds()).not.toContain(id);
      await expect(connectionIds('openai')).rejects.toMatchObject(notInPlan);
      await expect(owner.integrations.subscriptions({ key: 'openai' })).rejects.toMatchObject(
        notInPlan,
      );
      await expect(
        owner.integrations.records({ key: 'openai', recordType: 'models' }),
      ).rejects.toMatchObject(notInPlan);
    } finally {
      config.saas.enabled = true;
      await own.close();
    }
  });
});
