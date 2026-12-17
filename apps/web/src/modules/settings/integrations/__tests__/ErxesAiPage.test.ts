// @vitest-environment happy-dom
import type { Integration } from '@erxes/core-contract';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  links,
  renderSettings,
  resetSettings,
  setUpSettings,
  unmount,
} from '../../__tests__/settingsHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({
    CONFIG: (await import('../../__tests__/settingsHarness')).CONFIGS[id],
  }),
}));

vi.mock('~/modules/auth/session', async () => {
  const harness = await import('../../__tests__/settingsHarness');

  return {
    useCan: () => (action: string) => harness.member.can(action),
    useSession: () => ({ organization: { country: 'MN' } }),
  };
});

const MANAGE_URL = 'https://erxes.io/organizations/acme/billing';

const ERXES_AI: Integration = {
  key: 'erxes',
  name: 'Erxes AI',
  summary: 'AI models through Erxes AI, for the assistant and AI employees.',
  category: 'ai',
  plugin: null,
  connection: null,
  countries: [],
  permission: 'assistant.manage',
  scopes: ['org', 'personal'],
  dashboard: 'https://new.erxes.io',
  keyed: false,
  fields: [],
  sms: false,
  payments: null,
  oauth: null,
  status: { state: 'connected', count: null },
  actions: [],
};

const KEYED: Integration = {
  ...ERXES_AI,
  keyed: true,
  fields: [{ key: 'apiKey', label: 'API key', type: 'secret', optional: false }],
  status: { state: 'not-set-up', count: null },
};

/** Core as SaaS (Erxes AI managed) or self-hosted (Erxes AI connected with a key). */
const serve = (saas: boolean) =>
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url);

    if (pathname === '/core/v1/integrations') {
      return Response.json({ data: [saas ? ERXES_AI : KEYED] });
    }

    if (pathname === '/core/v1/integrations/connections') return Response.json({ data: [] });

    if (pathname === '/core/v1/plan') {
      return Response.json({ saas, aiLocked: false, manageUrl: saas ? MANAGE_URL : null });
    }

    throw new Error('offline');
  });

const buttons = (container: Element) =>
  [...container.querySelectorAll('button')].map((button) => button.textContent.trim());

beforeAll(setUpSettings);

beforeEach(resetSettings);

afterEach(unmount);

describe('Erxes AI’s page in Settings › Integrations', () => {
  it('on SaaS, says Erxes AI comes with the workspace and links its model and credits, with no key to add', async () => {
    serve(true);

    const container = await renderSettings(
      '/settings/integrations/erxes',
      'Erxes AI comes with your erxes.io workspace',
    );

    expect(container.querySelector('h1')?.textContent).toBe('Erxes AI');
    expect(container.textContent).toContain('Connected');
    await vi.waitFor(() =>
      expect(links(container)).toEqual(
        expect.arrayContaining([
          ['Assistant model', '/settings/assistant-model'],
          ['Billing and credits', MANAGE_URL],
        ]),
      ),
    );
    expect(buttons(container)).not.toContain('Connect');
    expect(container.textContent).not.toContain('Nothing connected yet.');
  });

  it('on a self-hosted server, connects Erxes AI with an API key like any AI provider', async () => {
    serve(false);

    const container = await renderSettings(
      '/settings/integrations/erxes',
      'Nothing connected yet.',
    );

    expect(container.querySelector('h1')?.textContent).toBe('Erxes AI');
    expect(buttons(container)).toContain('Connect');
    expect(container.textContent).not.toContain('Erxes AI comes with your erxes.io workspace');
    expect(container.textContent).not.toContain('Billing and credits');
  });
});
