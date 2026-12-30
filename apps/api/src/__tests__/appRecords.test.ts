import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { SESSION_COOKIE } from '~/http/cookies';
import { useAutomations } from './automations.fixture';
import { useTestDatabase } from './db';
import { fakeGateway, urlOf } from './fakeGateway';

const GITHUB = 'https://api.github.com';

const INSTALLATION = 4402;

const APP_TOKEN = 'ghs_test_acme';

/** What the builder's pickers list from the apps' own accounts, with the step's connection. */
describe('app records for the builder’s pickers', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useAutomations();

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
    [
      `GET ${GITHUB}/installation/repositories`,
      {
        repositories: [
          { name: 'shop', private: true, owner: { login: 'acme' } },
          { name: 'notes', owner: { login: 'dana' } },
          { name: 'site', owner: { login: 'acme' } },
        ],
      },
    ],
    [
      `GET ${GITHUB}/repos/acme/shop/actions/workflows`,
      {
        workflows: [
          { name: 'Deploy', path: '.github/workflows/deploy.yml' },
          { name: 'Tests', path: '.github/workflows/test.yml' },
        ],
      },
    ],
  ]);

  const dana = { id: 'cus_2', name: 'Dana Bat', email: 'dana@acme.mn' };

  const stripe = fakeGateway([
    ['GET /balance', { object: 'balance' }],
    ['GET locked', { error: { message: 'Customer search is not available in your country' } }, 400],
    ['GET /customers/search', { data: [dana] }],
    ['GET /customers?', { data: [{ id: 'cus_1', email: 'bold@acme.mn' }, dana] }],
  ]);

  const callsTo = (gateway: typeof github, start: string) =>
    gateway.calls.filter((call) => call.url.startsWith(start));

  let githubId = '';

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      const url = urlOf(input);

      if (url.startsWith(`${GITHUB}/`) || url.startsWith('https://github.com/'))
        return github.fetch(input, init);

      if (url.startsWith('https://api.stripe.com/')) return stripe.fetch(input, init);

      return realFetch(input, init);
    });

    const { url } = await t.owner().githubApp.signIn();
    const state = new URL(url).searchParams.get('state') ?? '';

    const back = await fetch(
      t.url(`/core/v1/integrations/github/app/callback?code=gh-code&state=${state}`),
      { redirect: 'manual', headers: { cookie: `${SESSION_COOKIE}=${await t.token()}` } },
    );

    const ticket =
      new URL(back.headers.get('location') ?? '', 'http://x').searchParams.get('github') ?? '';

    githubId = (await t.owner().githubApp.connect({ ticket, installationId: INSTALLATION })).id;

    await t.owner().integrations.connect({
      key: 'stripe',
      name: 'Shop',
      keys: { secretKey: 'sk_test_shop' },
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const githubRecords = (recordType: string, parents?: string[], search?: string) =>
    t
      .owner()
      .integrations.records({ key: 'github', recordType, connection: githubId, parents, search })
      .then(({ data }) => data);

  const customers = (search?: string) =>
    t
      .owner()
      .integrations.records({ key: 'stripe', recordType: 'customer', search })
      .then(({ data }) => data);

  it('lists GitHub owners, an owner’s repositories, and a repository’s workflows by file', async () => {
    expect(await githubRecords('owner')).toEqual([
      { value: 'acme', label: 'acme' },
      { value: 'dana', label: 'dana' },
    ]);
    expect(await githubRecords('repository', ['acme'])).toEqual([
      { value: 'shop', label: 'shop (private)' },
      { value: 'site', label: 'site' },
    ]);
    expect(await githubRecords('workflow', ['shop', 'acme'])).toEqual([
      { value: 'deploy.yml', label: 'Deploy (deploy.yml)' },
      { value: 'test.yml', label: 'Tests (test.yml)' },
    ]);
    expect(callsTo(github, `${GITHUB}/repos/acme/shop`).at(-1)?.auth).toBe(`Bearer ${APP_TOKEN}`);
  });

  it('finds a record by its name, whatever the case typed', async () => {
    expect(await githubRecords('repository', ['acme'], 'SITE')).toEqual([
      { value: 'site', label: 'site' },
    ]);
  });

  it('lists none of a record that hangs under another until that one is picked', async () => {
    expect(await githubRecords('repository')).toEqual([]);
    expect(await githubRecords('workflow', ['shop'])).toEqual([]);
  });

  it('answers none for what GitHub has no list of, which steps take from the run', async () => {
    expect(await githubRecords('comment', ['shop', 'acme'])).toEqual([]);

    const { actions } = await t.owner().automations.catalog({});
    const edit = actions.find((action) => action.type === 'github.edit_comment');

    expect(edit?.fields.map(({ key, type, recordType }) => [key, type, recordType])).toEqual([
      ['connection', 'connection', undefined],
      ['owner', 'plugin_record', 'owner'],
      ['repository', 'plugin_record', 'repository'],
      ['comment', 'plugin_record', 'comment'],
      ['body', 'longtext', undefined],
    ]);
  });

  it('lists the newest Stripe customers, and asks Stripe for the ones whose name or email holds what was typed', async () => {
    expect(await customers()).toEqual([
      { value: 'cus_1', label: 'bold@acme.mn' },
      { value: 'cus_2', label: 'Dana Bat · dana@acme.mn' },
    ]);
    expect(await customers('dana')).toEqual([{ value: 'cus_2', label: 'Dana Bat · dana@acme.mn' }]);

    const asked = new URL(stripe.calls.at(-1)?.url ?? '').searchParams.get('query');

    expect(asked).toBe('name~"dana" OR email~"dana"');
  });

  it('gives Stripe’s own reason when it refuses, as the service says it', async () => {
    await expect(customers('locked')).rejects.toMatchObject({
      status: 400,
      code: 'GATEWAY_REFUSED',
      message: 'Stripe: Customer search is not available in your country',
    });
  });

  it('refuses a member who may not manage the app, and another organisation has nothing connected', async () => {
    await expect(
      t.member().integrations.records({ key: 'stripe', recordType: 'customer' }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    await expect(
      t.other().integrations.records({ key: 'stripe', recordType: 'customer' }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'NOT_CONNECTED',
      message: 'Stripe is not connected: connect it in Settings › Integrations',
    });
  });

  it('a connection of another app, or one that is gone, lists nothing and says why', async () => {
    await expect(
      t
        .owner()
        .integrations.records({ key: 'stripe', recordType: 'customer', connection: githubId }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'NOT_CONNECTED',
      message: 'That Stripe connection is gone or turned off',
    });
  });

  it('the app triggers’ id settings are pickers of the app’s records', async () => {
    const { apps } = await t.owner().automations.catalog({});

    const paramsOf = (app: string, trigger: string) =>
      apps
        .find((item) => item.key === app)
        ?.triggers.find((item) => item.key === trigger)
        ?.params.map(({ key, recordType, dependsOn }) => ({ key, recordType, dependsOn }));

    expect(paramsOf('github', 'issue_opened')).toEqual([
      { key: 'owner', recordType: 'owner', dependsOn: undefined },
      { key: 'repository', recordType: 'repository', dependsOn: 'owner' },
    ]);
    expect(apps.find((item) => item.key === 'github')?.records).toEqual([
      'owner',
      'organization',
      'repository',
      'workflow',
      'issue',
      'pull',
      'release',
    ]);
  });

  it('a catalog search answers the best matches first, with only their apps, triggers and connections', async () => {
    const found = await t.owner().automations.catalog({ search: 'github issue opened' });
    const types = found.triggers.map((trigger) => trigger.type);

    expect(types[0]).toBe('app.github.issue_opened');
    expect(types).not.toContain('app.github.push');
    expect(found.actions[0]?.type).toBe('github.create_issue');
    expect(found.apps.map((app) => app.key)).toEqual(['github']);
    expect(found.apps[0]?.connections).toEqual([{ id: githubId, name: 'acme', status: 'active' }]);
    expect(found.apps[0]?.triggers.map((trigger) => trigger.type).toSorted()).toEqual(
      types.filter((type) => type.startsWith('app.github.')).toSorted(),
    );

    const comment = await t.owner().automations.catalog({ search: 'github comment', limit: 2 });

    expect(comment.actions.map((action) => action.type)).toEqual([
      'github.add_comment',
      'github.edit_comment',
    ]);
    expect(comment.triggers).toHaveLength(2);
    expect(comment.triggers[0]?.type).toBe('app.github.issue_comment_created');

    const nothing = await t.owner().automations.catalog({ search: 'zzqx' });

    expect(nothing).toEqual({ triggers: [], actions: [], apps: [] });

    const whole = await t.owner().automations.catalog({});

    expect(whole.triggers.map((trigger) => trigger.type)).toContain('app.github.push');
    expect(whole.apps.map((app) => app.key)).toContain('telegram');
    expect(whole.apps.map((app) => app.key)).not.toContain('facebook');
  });
});
