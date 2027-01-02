import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { SESSION_COOKIE } from '~/http/cookies';
import { chat, resultsOf, userMessage } from './assistantChat';
import { askThroughAutomation } from './automationAsk';
import { useTestDatabase } from './db';
import { fakeGateway, urlOf } from './fakeGateway';
import { connectProvider, fakeModel, lastToolResult, type Script } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';
import { giveEmployeeRole, teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0011';

const GITHUB = 'https://api.github.com';

const INSTALLATION = 5501;

const APP_TOKEN = 'ghs_installation_org';

const ISSUE = {
  number: 7,
  html_url: 'https://github.com/acme/shop/issues/7',
  state: 'open',
  title: 'Restock',
  labels: [],
  comments: 0,
  created_at: '2026-11-26T00:00:00Z',
};

const CREATE = {
  procedure: 'github.create_issue',
  input: { owner: 'acme', repository: 'shop', title: 'Restock' },
};

const callThen =
  (call: Record<string, unknown>): Script =>
  (request) =>
    lastToolResult(request) === null ? { tool: 'callApi', input: call } : { text: 'Done.' };

describe('The assistant runs connected apps’ actions', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const github = fakeGateway([
    ['POST https://github.com/login/oauth/access_token', { access_token: 'ghu_owner' }],
    [
      `GET ${GITHUB}/user/installations`,
      { installations: [{ id: INSTALLATION, account: { login: 'acme', avatar_url: null } }] },
    ],
    [
      `POST ${GITHUB}/app/installations/${INSTALLATION}/access_tokens`,
      { token: APP_TOKEN, expires_at: '2099-01-01T00:00:00Z' },
    ],
    [`POST ${GITHUB}/repos/acme/shop/issues`, ISSUE, 201],
  ]);

  const issueAuth = () =>
    github.calls
      .filter((call) => call.method === 'POST' && call.url.endsWith('/repos/acme/shop/issues'))
      .map((call) => call.auth);

  const ask = (api: CoreClient, script: Script) => {
    model.script(script);

    return chat(api, { message: userMessage('Open a Restock issue'), model: 'kimi-k3' });
  };

  const connectOrg = async () => {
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
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await connectOrg();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await model.close();
  });

  it('finds an app’s action, with the organisation connections the member may pick', async () => {
    await ask(t.owner(), (request) =>
      lastToolResult(request) === null
        ? { tool: 'searchApi', input: { query: 'github create issue' } }
        : { text: 'Found.' },
    );

    expect(model.lastToolResult()).toContain('"procedure":"github.create_issue"');
    expect(model.lastToolResult()).toContain('(acme)');
  });

  it('opens it on the organisation’s GitHub once an owner, whose role manages it, approves', async () => {
    const opened = issueAuth().length;
    const { threadId, view } = await ask(t.owner(), callThen(CREATE));

    expect(resultsOf(view, 'callApi')).toEqual([
      expect.objectContaining({ ok: false, code: 'WAITING_FOR_APPROVAL' }),
    ]);
    expect(issueAuth()).toHaveLength(opened);

    const { data } = await t.owner().assistant.changes({ id: threadId });

    expect(data).toMatchObject([
      {
        summary: 'GitHub: Create an issue',
        effect: 'outside',
        status: 'waiting',
        facts: [
          { label: 'Owner', value: 'acme' },
          { label: 'Repository', value: 'shop' },
          { label: 'Title', value: 'Restock' },
        ],
      },
    ]);

    const id = data[0]?.id ?? '';

    expect(await t.owner().assistant.decideChange({ id, decision: 'approve' })).toMatchObject({
      status: 'done',
    });
    expect(issueAuth().slice(opened)).toEqual([`Bearer ${APP_TOKEN}`]);
  });

  it('refuses the organisation’s GitHub to a member whose role doesn’t manage it', async () => {
    const { data } = await t.owner().integrations.connections({ key: 'github' });
    const [shared] = data;
    const opened = issueAuth().length;

    await ask(
      t.member(),
      callThen({ ...CREATE, input: { ...CREATE.input, connection: shared?.id } }),
    );

    expect(model.lastToolResult()).toContain('UNKNOWN_PROCEDURE');
    expect(issueAuth()).toHaveLength(opened);
  });

  it('asks as well when a field it may leave out comes as null', async () => {
    const opened = issueAuth().length;

    const { view } = await ask(
      t.owner(),
      callThen({ ...CREATE, input: { ...CREATE.input, body: null } }),
    );

    expect(resultsOf(view, 'callApi')).toMatchObject([{ ok: false, code: 'WAITING_FOR_APPROVAL' }]);
    expect(issueAuth()).toHaveLength(opened);
  });

  it('opens it on the organisation’s GitHub when the employee’s role opens GitHub', async () => {
    const agent = await teamAgent(t.owner(), 'Restocker');

    await giveEmployeeRole(t.owner(), agent.userId, ['integrations.manage']);

    model.script(callThen(CREATE));

    const { run } = await askThroughAutomation(
      t.owner(),
      agent.userId,
      'Restock',
      'Open a Restock issue',
    );

    expect(run.status).toBe('succeeded');
    expect(model.lastToolResult()).toContain('https://github.com/acme/shop/issues/7');
    expect(issueAuth().at(-1)).toBe(`Bearer ${APP_TOKEN}`);
  });

  it('refuses an agent whose role doesn’t open GitHub, and calls nothing', async () => {
    const agent = await teamAgent(t.owner(), 'No apps');
    const opened = issueAuth().length;

    model.script(callThen(CREATE));

    await askThroughAutomation(t.owner(), agent.userId, 'Restock', 'Open a Restock issue');

    expect(model.lastToolResult()).toContain(
      `"code":"FORBIDDEN","message":"The agent's access doesn't open GitHub"`,
    );
    expect(model.lastToolResult()).toContain('"lacking":"agent"');
    expect(issueAuth()).toHaveLength(opened);
  });

  it('keeps an app the member has no connection to out of reach', async () => {
    await ask(
      t.member(),
      callThen({ procedure: 'telegram.send_message', input: { chatId: '1', text: 'hi' } }),
    );

    expect(model.lastToolResult()).toContain('UNKNOWN_PROCEDURE');
  });

  it('refuses the agent for a member who can’t manage GitHub, though its role opens it', async () => {
    const agent = await teamAgent(t.owner(), 'Issue opener');

    await giveEmployeeRole(t.owner(), agent.userId, ['integrations.manage']);

    const role = await t.owner().roles.create({
      name: 'Automations, no apps',
      permissions: ['automations.view', 'automations.manage', 'contacts.view'],
    });

    await t.owner().users.update({ id: t.ids.member, role: role.key });

    const opened = issueAuth().length;

    model.script(callThen(CREATE));

    await askThroughAutomation(t.member(), agent.userId, 'Restock', 'Open a Restock issue');

    expect(model.lastToolResult()).toContain(
      `"code":"FORBIDDEN","message":"You don't have integrations.manage, so the agent can't do it for you"`,
    );
    expect(model.lastToolResult()).toContain('"lacking":"member"');
    expect(issueAuth()).toHaveLength(opened);
  });

  it('finds no action, rather than a missing right, for an app the organisation hasn’t connected', async () => {
    const agent = await teamAgent(t.owner(), 'Messenger');

    await giveEmployeeRole(t.owner(), agent.userId, ['integrations.manage']);

    model.script(
      callThen({ procedure: 'telegram.send_message', input: { chatId: '1', text: 'hi' } }),
    );

    await askThroughAutomation(t.owner(), agent.userId, 'Ping', 'Send hi on Telegram');

    expect(model.lastToolResult()).toContain(
      `"code":"UNKNOWN_PROCEDURE","message":"No procedure is named telegram.send_message; use searchApi"`,
    );
  });

  it('checks customer keys against the maker but keeps team access after the maker is demoted', async () => {
    const member = (await t.owner().roles.list({})).data.find((role) => role.key === 'member');

    if (!member) throw new Error('Missing Member role');

    const maker = await t.owner().roles.create({
      name: 'Agent maker',
      permissions: ['assistant.manage', 'integrations.manage', ...member.permissions],
    });

    const noApps = await t.owner().roles.create({
      name: 'Agent maker, no apps',
      permissions: ['assistant.manage', 'contacts.view'],
    });

    const make = (name: string, integrations: string[]) =>
      t.member().agents.create({
        name,
        instructions: `You are ${name}.`,
        access: { areas: { contacts: 'read' }, integrations },
        inTeam: false,
      });

    await t.owner().users.update({ id: t.ids.member, role: noApps.key });

    await expect(make('Too far', ['github'])).rejects.toMatchObject({
      code: 'BEYOND_OWN_PERMISSIONS',
      message: "You can't give GitHub: your role doesn't allow it",
    });

    await t.owner().users.update({ id: t.ids.member, role: maker.key });

    await expect(make('Unknown app', ['nope'])).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      message: 'No app is named nope',
    });

    const agent = await t
      .member()
      .agents.create({ name: 'Member made', instructions: 'Open an issue.', inTeam: true });

    await giveEmployeeRole(t.owner(), agent.userId ?? '', ['integrations.manage']);
    const opened = issueAuth().length;

    model.script(callThen(CREATE));

    const { run } = await askThroughAutomation(
      t.owner(),
      agent.userId ?? '',
      'Restock',
      'Open a Restock issue',
    );

    expect(run.status).toBe('succeeded');
    expect(issueAuth()).toHaveLength(opened + 1);

    await t.owner().users.update({ id: t.ids.member, role: noApps.key });
    model.script(callThen(CREATE));

    await askThroughAutomation(t.owner(), agent.userId ?? '', 'Restock', 'Open a Restock issue');

    expect(model.lastToolResult()).toContain('https://github.com/acme/shop/issues/7');
    expect(issueAuth()).toHaveLength(opened + 2);
  });
});
