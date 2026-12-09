import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { BEARER, fakeMcp } from './fakeMcp';
import { connectProvider, fakeModel, inSteps, type Reply, systemOf } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0031';

const WEATHER = { procedure: 'mcp:weather:get_weather', input: { city: 'Ulaanbaatar' } };

const Found = z.object({
  procedures: z.array(z.object({ procedure: z.string(), changes: z.boolean() })),
});

describe("a new member's welcome run", () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const welcome = (api: CoreClient, ...replies: Reply[]) => {
    model.script(inSteps(...replies, { text: 'Done.' }));

    return chat(api, {
      model: 'kimi-k3',
      message: userMessage('Start my personal setup in Acme.'),
      purpose: 'member-welcome',
    });
  };

  const lastChat = () => {
    const request = model.chats().at(-1);

    if (!request) throw new Error('The model was not asked');

    return request;
  };

  const toolsOffered = () => lastChat().tools?.map((tool) => tool.function.name) ?? [];

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await t.owner().assistant.updateSettings({ codeMode: true });
  });

  afterAll(() => model.close());

  it('offers reads, the member’s own settings and memory, and no workspace tools', async () => {
    await welcome(t.member());

    expect(toolsOffered().toSorted()).toEqual([
      'callApi',
      'forget',
      'loadSkill',
      'remember',
      'removeSkill',
      'saveSkill',
      'searchApi',
      'setStartPage',
      'updateNotificationSettings',
    ]);
    expect(systemOf(lastChat())).toContain('personal welcome of a team member');
    expect(systemOf(lastChat())).not.toContain('they are the owner setting up');
  });

  it('keeps the full tools in an ordinary chat', async () => {
    model.script(() => ({ text: 'Hello' }));
    await chat(t.member(), { model: 'kimi-k3', message: userMessage('Hi') });

    expect(toolsOffered()).toEqual(
      expect.arrayContaining(['listConnectable', 'createArtifact', 'webSearch', 'runCode']),
    );
    expect(toolsOffered()).not.toContain('setStartPage');
  });

  it('refuses a write even when the member’s role allows it', async () => {
    const { view } = await welcome(t.member(), {
      tool: 'callApi',
      input: { procedure: 'tags.create', input: { type: 'customer', name: 'VIP' } },
    });

    expect(resultsOf(view, 'callApi')).toEqual([
      expect.objectContaining({ ok: false, code: 'CHANGES_DATA' }),
    ]);
    expect((await t.member().tags.list({ type: 'customer' })).data).toEqual([]);
  });

  it('lists only procedures that change nothing', async () => {
    const { view } = await welcome(t.member(), {
      tool: 'searchApi',
      input: { query: 'create tag', limit: 20 },
    });

    const { procedures } = Found.parse(resultsOf(view, 'searchApi')[0]);

    expect(procedures.map((procedure) => procedure.procedure)).toContain('tags.list');
    expect(procedures.filter((procedure) => procedure.changes)).toEqual([]);
  });

  it('refuses a workspace skill, even for the owner', async () => {
    const { view } = await welcome(t.owner(), {
      tool: 'saveSkill',
      input: {
        name: 'team-handbook',
        description: 'How we work',
        instructions: '1. Read it',
        scope: 'org',
      },
    });

    expect(resultsOf(view, 'saveSkill')).toEqual([
      expect.objectContaining({ ok: false, code: 'NOT_ALLOWED' }),
    ]);
    expect((await t.owner().assistant.skills()).org).toEqual([]);
  });

  it('sets the member’s start page and notifications, and no one else’s', async () => {
    const { view } = await welcome(
      t.member(),
      { tool: 'setStartPage', input: { page: 'contacts' } },
      { tool: 'updateNotificationSettings', input: { email: false } },
    );

    expect(resultsOf(view, 'setStartPage')).toEqual([expect.objectContaining({ ok: true })]);
    expect((await t.member().auth.me()).appearance.startPage).toBe('contacts');
    expect((await t.member().notifications.settings()).email).toBe(false);
    expect((await t.owner().auth.me()).appearance.startPage).toBeNull();
    expect((await t.owner().notifications.settings()).email).toBe(true);
  });

  it('refuses a start page the member’s role does not open', async () => {
    const { view } = await welcome(t.member(), {
      tool: 'setStartPage',
      input: { page: 'automations' },
    });

    expect(resultsOf(view, 'setStartPage')).toEqual([
      expect.objectContaining({ ok: false, code: 'FORBIDDEN' }),
    ]);
  });

  it('reaches none of the member’s connected MCP tools', async () => {
    const mcp = await fakeMcp();

    try {
      await t.member().assistant.addMcpServer({
        url: mcp.url('/bearer/mcp'),
        name: 'Weather',
        auth: 'bearer',
        bearerToken: BEARER,
      });

      const { view } = await welcome(
        t.member(),
        { tool: 'searchApi', input: { query: 'weather', limit: 20 } },
        { tool: 'callApi', input: WEATHER },
      );

      const found = Found.parse(resultsOf(view, 'searchApi')[0]).procedures;

      expect(found.map((entry) => entry.procedure)).not.toContain(WEATHER.procedure);
      expect(resultsOf(view, 'callApi')).toEqual([
        expect.objectContaining({ ok: false, code: 'UNKNOWN_PROCEDURE' }),
      ]);
      expect(mcp.seen.calls).toEqual([]);

      model.script(inSteps({ tool: 'callApi', input: WEATHER }, { text: 'Done.' }));

      const ordinary = await chat(t.member(), {
        model: 'kimi-k3',
        message: userMessage('Weather?'),
      });

      expect(resultsOf(ordinary.view, 'callApi')).toEqual([expect.objectContaining({ ok: true })]);
    } finally {
      await mcp.close();
    }
  });

  it('starts only a new conversation with the assistant', async () => {
    const { threadId } = await welcome(t.member());

    await expect(
      t.member().assistant.send({
        threadId,
        message: userMessage('Again'),
        purpose: 'member-welcome',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
