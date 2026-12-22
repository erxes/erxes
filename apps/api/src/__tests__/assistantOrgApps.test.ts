import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { chat, userMessage } from './assistantChat';
import { askThroughAutomation } from './automationAsk';
import { useTestDatabase } from './db';
import { fakeGateway, urlOf } from './fakeGateway';
import { connectProvider, fakeModel, lastToolResult } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';
import { giveEmployeeRole, teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0012';

const CUSTOMERS = {
  procedure: 'integrations.records',
  input: { key: 'stripe', recordType: 'customer' },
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
          id: 'customer',
          type: 'action',
          action: 'stripe.create_customer',
          input: { email: 'dana@acme.mn', name: 'Dana Bat' },
        },
      ],
    },
  },
};

describe('A member’s own assistant and an app only the organisation connects', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const stripe = fakeGateway([
    ['GET /balance', { object: 'balance' }],
    ['GET /customers?', { data: [{ id: 'cus_1', name: 'Dana Bat', email: 'dana@acme.mn' }] }],
  ]);

  const answerTo = async (api: CoreClient, call: Record<string, unknown>) => {
    model.script((request) =>
      lastToolResult(request) === null ? { tool: 'callApi', input: call } : { text: 'Done.' },
    );

    await chat(api, { message: userMessage('Add our new customer to Stripe'), model: 'kimi-k3' });

    return model.lastToolResult();
  };

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) =>
      urlOf(input).startsWith('https://api.stripe.com/')
        ? stripe.fetch(input, init)
        : realFetch(input, init),
    );

    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);

    await t.owner().integrations.connect({
      key: 'stripe',
      name: 'Shop',
      keys: { secretKey: 'sk_test_shop' },
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await model.close();
  });

  it('lists the organisation’s Stripe customers for an owner', async () => {
    expect(await answerTo(t.owner(), CUSTOMERS)).toContain('Dana Bat');
  });

  it('finds nothing wrong with an owner’s Stripe customer step', async () => {
    expect(await answerTo(t.owner(), CHECK)).toContain('"problems":[]');
  });

  it('refuses the customers to a member whose role doesn’t manage Stripe', async () => {
    expect(await answerTo(t.member(), CUSTOMERS)).toContain('NOT_ALLOWED');
  });

  const askAgent = async (access: Parameters<typeof teamAgent>[2]) => {
    const agent = await teamAgent(t.owner(), 'Bookkeeper', access);

    await giveEmployeeRole(t.owner(), agent.userId, ['payments.manage']);

    model.script((request) =>
      lastToolResult(request) === null ? { tool: 'callApi', input: CUSTOMERS } : { text: 'Done.' },
    );

    await askThroughAutomation(t.owner(), agent.userId, 'Customers', 'List our Stripe customers');

    return model.lastToolResult();
  };

  it('lists the customers to an AI employee whose access opens Stripe', async () => {
    expect(await askAgent({ areas: { contacts: 'read' }, integrations: ['stripe'] })).toContain(
      'Dana Bat',
    );
  });

  it('refuses the customers to an AI employee whose access doesn’t open Stripe', async () => {
    expect(await askAgent({ areas: { contacts: 'read' } })).toContain('"code":"NOT_ALLOWED"');
  });
});
