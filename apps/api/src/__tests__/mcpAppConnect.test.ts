import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { logger } from '~/logger';
import { useTestDatabase } from './db';
import { VAULT_KEY } from './fakeOneVault';
import { GARBLED_KEY, REFUSED_KEY } from './fakeVaultApps';
import { useTwoOrgs } from './support';
import { beginApp, completeApp, useVault } from './vaultFixture';

const EXPIRED = { status: 400, code: 'INVALID_LINK' };

describe('connecting an app', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { vault, connect } = useVault(t);

  afterEach(() => vi.useRealTimers());

  it('offers the popular apps, and every app that can be connected', async () => {
    const { appsEnabled, popularApps } = await t.member().assistant.mcpServers({});

    expect(appsEnabled).toBe(true);
    expect(popularApps.slice(0, 2).map(({ name }) => name)).toEqual(['Gmail', 'Google Calendar']);

    const { data } = await t.member().assistant.mcpApps({});

    expect(data.map(({ slug }) => slug)).toEqual([
      'gmail',
      'slack',
      'github',
      'google-calendar',
      'trello',
      'jira',
      'ramp',
      'stripe',
      '1-password',
    ]);
    expect(data.map(({ iconUrl }) => new URL(iconUrl).pathname)).toEqual(
      data.map(({ slug }) => `/connectors/${slug}.svg`),
    );
  });

  it('waits for the member to sign in, then saves one connector however often it is asked', async () => {
    const { url, ticket, app } = await beginApp(t.member(), 'gmail');

    expect(app.name).toBe('Gmail');
    expect(vault().seen.identities.at(-1)).toBe(`user:${t.ids.org}:${t.ids.member}`);
    expect(await t.member().assistant.completeAppConnect({ ticket })).toEqual({
      status: 'pending',
    });

    vault().answer(url, true);

    const saved = await Promise.all([1, 2, 3].map(() => completeApp(t.member(), ticket)));
    const again = await completeApp(t.member(), ticket);
    const { data } = await t.member().assistant.mcpServers({});

    expect(new Set([...saved, again].map(({ id }) => id))).toEqual(new Set([data[0]?.id]));
    expect(data).toEqual([
      expect.objectContaining({
        name: 'Gmail',
        slug: 'gmail',
        transport: 'vault',
        auth: 'vault',
        status: 'active',
        scope: 'personal',
        ownerId: t.ids.member,
        apps: [
          {
            slug: 'gmail',
            name: 'Gmail',
            iconUrl: 'https://assets.withone.ai/connectors/gmail.svg',
          },
        ],
      }),
    ]);
    expect(data[0]?.tools.map(({ name, readOnly }) => [name, readOnly])).toEqual([
      ['find_actions', true],
      ['execute_action', false],
    ]);
    expect(JSON.stringify([again, data, ticket])).not.toMatch(/live::|one-account-key/);
  });

  it('says a refused sign-in did not finish, and connects on the next try', async () => {
    const { url, ticket } = await beginApp(t.member(), 'slack');

    vault().answer(url, false);
    expect(await t.member().assistant.completeAppConnect({ ticket })).toEqual({
      status: 'failed',
      error: 'Slack did not finish signing in',
    });
    expect((await connect(t.member(), 'slack')).status).toBe('active');
  });

  it('takes a ticket only from the member and organisation it was made for, in its time', async () => {
    const { url, ticket } = await beginApp(t.owner(), 'gmail', { scope: 'org' });
    const [body = '', signature = ''] = ticket.split('.');

    const content: unknown = JSON.parse(Buffer.from(body, 'base64url').toString());

    const forged = Buffer.from(
      JSON.stringify({ ...Object(content), userId: t.ids.member }),
    ).toString('base64url');

    vault().answer(url, true);

    await expect(completeApp(t.member(), ticket)).rejects.toMatchObject(EXPIRED);
    await expect(completeApp(t.other(), ticket)).rejects.toMatchObject(EXPIRED);
    await expect(completeApp(t.member(), `${forged}.${signature}`)).rejects.toMatchObject(EXPIRED);
    await expect(completeApp(t.owner(), 'not-a-ticket')).rejects.toMatchObject(EXPIRED);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60_000 });
    await expect(completeApp(t.owner(), ticket)).rejects.toMatchObject(EXPIRED);
    vi.useRealTimers();

    expect((await completeApp(t.owner(), ticket)).scope).toBe('org');
  });

  it('asks for what an app needs before its sign-in', async () => {
    const form = await t.member().assistant.startAppConnect({ slug: 'jira' });

    expect(form).toMatchObject({
      kind: 'form',
      app: { slug: 'jira', name: 'Jira' },
      description: 'Securely connect your account',
      isOAuth: true,
      fields: [
        {
          name: 'JIRA_TENANT_DOMAIN',
          type: 'input',
          label: 'Site address',
          placeholder: 'your-team.atlassian.net',
          options: [],
          optional: false,
        },
      ],
    });

    await expect(
      t.member().assistant.startAppConnect({ slug: 'jira', formData: { other: 'x' } }),
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      data: {
        issues: [{ path: ['formData', 'JIRA_TENANT_DOMAIN'], message: 'Fill in Site address' }],
      },
    });

    await connect(t.member(), 'jira', { formData: { JIRA_TENANT_DOMAIN: 'acme', other: 'x' } });
    expect(vault().connections().at(-1)?.form).toEqual({ JIRA_TENANT_DOMAIN: 'acme' });
  });

  it('connects an app by its key, and says when the key is refused', async () => {
    const api = t.member().assistant;
    const form = await api.startAppConnect({ slug: 'stripe' });

    expect(form).toMatchObject({ kind: 'form', isOAuth: false, fields: [{ type: 'password' }] });

    await expect(
      api.startAppConnect({ slug: 'stripe', formData: { STRIPE_SECRET_KEY: REFUSED_KEY } }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'MCP_REFUSED',
      message: 'Stripe refused to connect. Check the details and try again.',
    });

    const done = await api.startAppConnect({
      slug: 'stripe',
      name: 'Stripe EU',
      formData: { STRIPE_SECRET_KEY: 'sk_live_1' },
    });

    expect(done).toMatchObject({
      kind: 'connected',
      server: { name: 'Stripe EU', slug: 'stripe_eu', status: 'active' },
    });
    expect(JSON.stringify(done)).not.toContain('sk_live_1');
    expect(vault().connections().at(-1)).toMatchObject({
      name: 'Stripe EU',
      form: { STRIPE_SECRET_KEY: 'sk_live_1' },
    });
  });

  it('logs why an answer is unusable, never the connection key in it', async () => {
    const warn = vi.spyOn(logger, 'warn');

    const { startAppConnect } = t.member().assistant;

    await expect(
      startAppConnect({ slug: 'stripe', formData: { STRIPE_SECRET_KEY: GARBLED_KEY } }),
    ).rejects.toMatchObject({ code: 'MCP_UNREACHABLE' });
    await expect(
      startAppConnect({ slug: 'stripe', formData: { STRIPE_SECRET_KEY: REFUSED_KEY } }),
    ).rejects.toMatchObject({ code: 'MCP_REFUSED' });

    const logged = warn.mock.calls.flatMap(([fields, message]) =>
      message === 'the app service gave no usable answer' ? [fields] : [],
    );

    warn.mockRestore();

    expect(vault().connections().at(-1)?.key).toMatch(/^live::stripe::/);
    expect(logged).toMatchObject([
      { path: 'connections', status: 200, err: { issues: [{ path: ['id'] }] } },
      { path: 'connections', status: 400, refusal: { correlationId: 'c-1', type: 'refused' } },
    ]);
    expect(inspect(logged, { depth: null })).not.toMatch(/live::|err::/);
  });

  it('shows every kind of question, and answers the hidden ones itself', async () => {
    const api = t.member().assistant;
    const form = await api.startAppConnect({ slug: '1-password' });

    if (form.kind !== 'form') throw new Error(form.kind);

    expect(form.fields.map(({ name, type, optional }) => [name, type, optional])).toEqual([
      ['SERVER_URL', 'input', false],
      ['TOKEN', 'password', false],
      ['REGION', 'select', false],
      ['VAULTS', 'number', true],
      ['NOTES', 'textarea', true],
      ['READ_ONLY', 'switch', true],
    ]);
    expect(form.fields[2]?.options).toEqual([
      { value: 'us', label: 'US (1password.com)' },
      { value: 'eu', label: 'Europe (1password.eu)' },
    ]);
    // Its example names the app service's own account.
    expect(form.fields[0]?.placeholder).toBe('');

    const answers = { SERVER_URL: 'https://op.acme.mn', TOKEN: 't', REGION: 'eu', VAULTS: 3 };

    await expect(
      api.startAppConnect({ slug: '1-password', formData: { ...answers, REGION: 'moon' } }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    await api.startAppConnect({
      slug: '1-password',
      formData: { ...answers, NOTES: '', READ_ONLY: true, API_VERSION: 'v9' },
    });
    expect(vault().connections().at(-1)?.form).toEqual({
      ...answers,
      READ_ONLY: true,
      API_VERSION: 'v1',
    });
  });

  it('saves an app that needs nobody’s consent at once', async () => {
    expect(await t.member().assistant.startAppConnect({ slug: 'ramp' })).toMatchObject({
      kind: 'connected',
      server: { name: 'Ramp', status: 'active' },
    });
  });

  it('connects for the organisation only with permission, and keeps organisations apart', async () => {
    await expect(beginApp(t.member(), 'gmail', { scope: 'org' })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });

    const shared = await connect(t.owner(), 'gmail', { scope: 'org' });

    expect(shared).toMatchObject({ scope: 'org', ownerId: null });
    expect(vault().seen.identities.at(-1)).toBe(`organization:${t.ids.org}`);

    const own = await connect(t.owner(), 'slack');

    const idsFor = async (api = t.member()) =>
      (await api.assistant.mcpServers({})).data.map(({ id }) => id);

    expect(await idsFor()).toEqual([shared.id]);
    expect(await idsFor(t.other())).toEqual([]);
    await expect(t.other().assistant.mcpServer({ id: shared.id })).rejects.toMatchObject({
      status: 404,
    });
    await expect(t.member().assistant.removeMcpServer({ id: own.id })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('refuses an app past the limit before anyone signs in', async () => {
    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        t.member().assistant.startAppConnect({ slug: 'ramp', name: `Ramp ${index}` }),
      ),
    );

    await expect(beginApp(t.member(), 'gmail')).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
  });

  it('finds no app that can’t be connected, and says when the service is down', async () => {
    await expect(beginApp(t.member(), 'unready')).rejects.toMatchObject({ status: 404 });

    const { url, ticket } = await beginApp(t.member(), 'gmail');

    vault().answer(url, true);
    vault().setDown(true);
    expect(await t.member().assistant.completeAppConnect({ ticket })).toEqual({
      status: 'pending',
    });
    await expect(beginApp(t.member(), 'gmail')).rejects.toMatchObject({
      status: 502,
      code: 'MCP_UNREACHABLE',
      message: 'Apps can’t be connected right now. Try again in a minute.',
    });

    vault().setDown(false);
    expect((await completeApp(t.member(), ticket)).name).toBe('Gmail');
  });

  it('offers no apps without an account key', async () => {
    const { ticket } = await beginApp(t.owner(), 'gmail');
    const on = config.integrations.one;

    config.integrations.one = { ...on, apiKey: null };

    try {
      const api = t.owner().assistant;

      expect(await api.mcpServers({})).toMatchObject({ appsEnabled: false, popularApps: [] });
      expect(await api.mcpApps({})).toEqual({ data: [] });
      await expect(api.startAppConnect({ slug: 'gmail' })).rejects.toMatchObject({
        status: 409,
        code: 'NOT_SET_UP',
      });
      await expect(api.completeAppConnect({ ticket })).rejects.toMatchObject({
        code: 'NOT_SET_UP',
      });
    } finally {
      config.integrations.one = on;
    }

    expect(on.apiKey).toBe(VAULT_KEY);
  });

  it('shows the popular apps while the whole list can’t be read', async () => {
    const on = config.integrations.one;

    config.integrations.one = { ...on, apiUrl: 'http://127.0.0.1:9' };

    try {
      const { data } = await t.owner().assistant.mcpApps({});

      expect(data).toHaveLength(24);
      await expect(beginApp(t.owner(), 'gmail')).rejects.toMatchObject({ code: 'MCP_UNREACHABLE' });
    } finally {
      config.integrations.one = on;
    }
  });
});
