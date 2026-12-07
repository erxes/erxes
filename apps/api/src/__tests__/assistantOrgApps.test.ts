import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { SESSION_COOKIE } from '~/http/cookies';
import { chat, userMessage } from './assistantChat';
import { askThroughAutomation } from './automationAsk';
import { useTestDatabase } from './db';
import { APP_ID, APP_SECRET, GRAPH, PAGE } from './facebook.fixture';
import { fakeGateway, urlOf } from './fakeGateway';
import { connectProvider, fakeModel, lastToolResult } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0012';

const PAGES = {
  procedure: 'integrations.records',
  input: { key: 'facebook', recordType: 'page' },
};

const CHECK = {
  procedure: 'automations.check',
  input: {
    definition: {
      trigger: {
        kind: 'event',
        event: 'core.customer.created',
        conditions: {
          match: 'all',
          rules: [{ path: 'subject.firstName', op: 'eq', value: 'Nobody' }],
        },
      },
      steps: [
        {
          id: 'post',
          type: 'action',
          action: 'facebook.publish_post',
          input: { page: PAGE, message: 'We are open' },
        },
      ],
    },
  },
};

describe('A member’s own assistant and an app only the organisation connects', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const facebook = fakeGateway([
    [`POST ${GRAPH}/oauth/access_token`, { access_token: 'user-token', expires_in: 5_184_000 }],
    [`GET ${GRAPH}/me?fields=id,name`, { id: '1040', name: 'Dana Bat' }],
    [`GET ${GRAPH}/me/accounts?fields=id,name`, { data: [{ id: PAGE, name: 'Shop page' }] }],
  ]);

  const answerTo = async (api: CoreClient, call: Record<string, unknown>) => {
    model.script((request) =>
      lastToolResult(request) === null ? { tool: 'callApi', input: call } : { text: 'Done.' },
    );

    await chat(api, { message: userMessage('Post on our Facebook page'), model: 'kimi-k3' });

    return model.lastToolResult();
  };

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) =>
      urlOf(input).startsWith('https://graph.facebook.com/')
        ? facebook.fetch(input, init)
        : realFetch(input, init),
    );

    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);

    await t.owner().integrations.setOAuthApp({
      key: 'facebook',
      clientId: APP_ID,
      clientSecret: APP_SECRET,
    });

    const { url } = await t.owner().integrations.authorize({ key: 'facebook', name: 'Shop' });
    const state = new URL(url).searchParams.get('state') ?? '';

    const back = await fetch(
      t.url(`/core/v1/integrations/oauth/callback?code=fb-code&state=${state}`),
      { redirect: 'manual', headers: { cookie: `${SESSION_COOKIE}=${await t.token()}` } },
    );

    if (back.status !== 302) throw new Error(`Facebook sign-in answered ${back.status}`);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await model.close();
  });

  it('lists the organisation’s Facebook pages for an owner', async () => {
    expect(await answerTo(t.owner(), PAGES)).toContain('Shop page');
  });

  it('finds nothing wrong with an owner’s Facebook post step', async () => {
    expect(await answerTo(t.owner(), CHECK)).toContain('"problems":[]');
  });

  it('refuses the pages to a member whose role doesn’t manage Facebook', async () => {
    expect(await answerTo(t.member(), PAGES)).toContain('NOT_ALLOWED');
  });

  const askAgent = async (access: Parameters<typeof teamAgent>[2]) => {
    const agent = await teamAgent(t.owner(), 'Poster', access);

    model.script((request) =>
      lastToolResult(request) === null ? { tool: 'callApi', input: PAGES } : { text: 'Done.' },
    );

    await askThroughAutomation(t.owner(), agent.userId, 'Pages', 'List our Facebook pages');

    return model.lastToolResult();
  };

  it('lists the pages to an AI employee whose access opens Facebook', async () => {
    expect(await askAgent({ areas: { contacts: 'read' }, integrations: ['facebook'] })).toContain(
      'Shop page',
    );
  });

  it('refuses the pages to an AI employee whose access doesn’t open Facebook', async () => {
    expect(await askAgent({ areas: { contacts: 'read' } })).toContain('"code":"NOT_ALLOWED"');
  });
});
