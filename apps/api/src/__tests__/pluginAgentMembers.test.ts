import { users } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { SESSION_COOKIE } from '~/http/cookies';
import { closeAgents } from '~/modules/agents/host';
import { jsonOf } from '~/modules/apiTools/results';
import { READ_CONTACTS } from './apiKeySupport';
import { adminDb, useTestDatabase } from './db';
import { fakeGateway, urlOf } from './fakeGateway';
import { connectProvider, fakeModel, inSteps, systemOf } from './fakeModel';
import { pluginApi } from './pluginApi';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0043';
const INSTRUCTIONS = 'You answer questions about leave for the HR team.';
const HELPER = { key: 'helper', name: 'Leave helper', summary: 'Answers questions about leave' };
const GITHUB = 'https://api.github.com';
const INSTALLATION = 5501;
const ORG_TOKEN = 'ghs_installation_org';
const OWN_TOKEN = 'ghp_owner_own';

const conversation = (name: string) => ({ key: 'helper', instance: 'bot-1', conversation: name });

const listCustomers = inSteps(
  { tool: 'callApi', input: { procedure: 'customers.list', input: {} } },
  { text: 'Done.' },
);

const toolResult = (text: string | null) => jsonOf(text ?? 'null');

describe('a plugin agent acting for a member', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let hr: Awaited<ReturnType<typeof pluginApi>>;
  let keyId = '';

  const github = fakeGateway([
    ['POST https://github.com/login/oauth/access_token', { access_token: 'ghu_owner' }],
    [
      `GET ${GITHUB}/user/installations`,
      { installations: [{ id: INSTALLATION, account: { login: 'acme', avatar_url: null } }] },
    ],
    [
      `POST ${GITHUB}/app/installations/${INSTALLATION}/access_tokens`,
      { token: ORG_TOKEN, expires_at: '2099-01-01T00:00:00Z' },
    ],
    [`GET ${GITHUB}/user`, { login: 'dana' }],
    [
      `POST ${GITHUB}/repos/acme/shop/issues`,
      {
        number: 7,
        html_url: 'https://github.com/acme/shop/issues/7',
        state: 'open',
        title: 'Restock',
        labels: [],
        comments: 0,
        created_at: '2026-11-26T00:00:00Z',
      },
      201,
    ],
  ]);

  const ask = (name: string, forUserId?: string) =>
    t.hr().agents.pluginAsk({
      ...conversation(name),
      text: 'Who are our customers?',
      ...(forUserId ? { forUserId } : {}),
    });

  const connectOrgGithub = async () => {
    const { url } = await t.owner().githubApp.signIn();
    const state = new URL(url).searchParams.get('state') ?? '';

    const back = await fetch(
      t.url(`/core/v1/integrations/github/app/callback?code=gh-code&state=${state}`),
      { redirect: 'manual', headers: { cookie: `${SESSION_COOKIE}=${await t.token()}` } },
    );

    const ticket =
      new URL(back.headers.get('location') ?? '', 'http://x').searchParams.get('github') ?? '';

    await t.owner().githubApp.connect({ ticket, installationId: INSTALLATION });
  };

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);

      return url.startsWith(`${GITHUB}/`) || url.startsWith('https://github.com/')
        ? github.fetch(input, init)
        : realFetch(input, init);
    });

    model = await fakeModel(KEY);
    hr = await pluginApi(t.url(''), 'hr');
    Object.assign(config.assistant.endpoints, { kimi: model.url });

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '3.0.0',
      scopes: ['agents:run'],
      api: { url: hr.url },
      agents: [HELPER],
      subscriptions: ['core.plugin_agent.*'],
    });
    await connectProvider(t.owner(), KEY);

    keyId = (
      await t.owner().apiKeys.create({
        ...READ_CONTACTS,
        name: 'Helper',
        lifetimeDays: null,
        plugin: 'hr',
        integrations: ['github'],
      })
    ).apiKey.id;

    const role = await t.owner().roles.create({ name: 'No contacts', permissions: [] });

    await adminDb().update(users).set({ role: role.key }).where(eq(users.id, t.ids.member));
    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId, audience: 'team' });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await closeAgents();
    await Promise.all([model.close(), hr.close()]);
  });

  it('does only what both its key and the member may, and says who lacks the permission', async () => {
    model.script(listCustomers);
    await ask('lacking', t.ids.member);

    expect(toolResult(model.lastToolResult())).toMatchObject({
      ok: false,
      code: 'NOT_ALLOWED',
      permission: 'contacts.view',
      lacking: 'member',
      message: "You don't have contacts.view, so the agent can't do it for you",
    });

    model.script(listCustomers);
    await ask('allowed', t.ids.owner);

    expect(toolResult(model.lastToolResult())).toMatchObject({ ok: true });

    model.script(listCustomers);
    await ask('key-alone');

    expect(toolResult(model.lastToolResult())).toMatchObject({ ok: true });
  });

  it('lists a refused call with the permission and who lacks it, and a done call with neither', async () => {
    const callsIn = async (name: string, forUserId: string) => {
      model.script(listCustomers);
      await ask(name, forUserId);

      return (await t.hr().agents.pluginRuns(conversation(name))).data.flatMap((run) => run.calls);
    };

    expect(await callsIn('listed-refused', t.ids.member)).toEqual([
      expect.objectContaining({
        procedure: 'customers.list',
        ok: false,
        permission: 'contacts.view',
        lacking: 'member',
      }),
    ]);
    expect(await callsIn('listed-done', t.ids.owner)).toEqual([
      expect.objectContaining({
        procedure: 'customers.list',
        ok: true,
        permission: null,
        lacking: null,
      }),
    ]);
  });

  it('acts for the member of each message, in one conversation', async () => {
    model.script(listCustomers);
    await ask('shared', t.ids.owner);
    expect(toolResult(model.lastToolResult())).toMatchObject({ ok: true });

    model.script(listCustomers);
    await ask('shared', t.ids.member);
    expect(toolResult(model.lastToolResult())).toMatchObject({ lacking: 'member' });
  });

  it("refuses a member who is off, a bot, or another organisation's", async () => {
    const bot = await teamAgent(t.owner(), 'Bot');

    for (const forUserId of [t.ids.disabled, bot.userId, t.ids.otherOwner, 'no-such-user1234']) {
      await expect(ask('refused', forUserId)).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
    }
  });

  it('talks to the team as staff, and to customers as before', async () => {
    model.script(() => ({ text: 'Twelve days.' }));
    await ask('team');

    const team = systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

    expect(team).toContain('You talk with a member of the team');
    expect(team).not.toContain('Never tell the customer about permissions');

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId });
    model.script(() => ({ text: 'Twelve days.' }));
    await ask('customer');

    const customer = systemOf(model.chats().at(-1) ?? { model: '', messages: [] });

    expect(customer).toContain('Never tell the customer about permissions');
    expect(customer).not.toContain('You talk with a member of the team');

    hr.answers.agentSetup = () => ({
      instructions: INSTRUCTIONS,
      audience: 'team',
      portalId: 'portal-1234567890',
    });
    await expect(ask('team-portal')).rejects.toMatchObject({
      status: 502,
      code: 'AGENT_RUN_FAILED',
    });

    hr.answers.agentSetup = () => ({ instructions: INSTRUCTIONS, keyId, audience: 'team' });
  });

  it("opens GitHub on the organisation's connection its key opens, never its maker's own", async () => {
    await t.owner().integrations.connect({
      key: 'github',
      name: 'Dana own',
      scope: 'personal',
      keys: { accessToken: OWN_TOKEN },
    });
    await connectOrgGithub();

    model.script(
      inSteps(
        {
          tool: 'callApi',
          input: {
            procedure: 'github.create_issue',
            input: { owner: 'acme', repository: 'shop', title: 'Restock' },
          },
        },
        { text: 'Opened.' },
      ),
    );
    await ask('github', t.ids.owner);

    expect(toolResult(model.lastToolResult())).toMatchObject({ ok: true });
    expect(
      github.calls
        .filter((call) => call.method === 'POST' && call.url.endsWith('/repos/acme/shop/issues'))
        .map((call) => call.auth),
    ).toEqual([`Bearer ${ORG_TOKEN}`]);
  });
});
