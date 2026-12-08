// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { mount, unmount } from './settingsHarness';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({ organization: { country: 'MN', currency: 'MNT' } }),
}));

/** Sales, installed with loyalty:read, and asking for loyalty:write in a newer version. */
const SALES = {
  name: 'sales',
  manifest: { title: 'Sales', version: '2.0.0' },
  installation: {
    status: 'active',
    statusReason: null,
    grantedScopes: ['loyalty:read'],
    installedAt: '2026-11-01T00:00:00.000Z',
  },
  requestedScopes: ['loyalty:read', 'loyalty:write'],
  needsApproval: true,
};

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', async (request: Request) =>
    new URL(request.url).pathname === '/core/v1/plugins'
      ? Response.json({ data: [SALES] })
      : Response.json({ code: 'NOT_FOUND' }, { status: 404 }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await import('../plugins/PluginsSettingsPage');
}, 30_000);

afterEach(unmount);

afterAll(async () => {
  const { i18n } = await import('~/i18n');

  await i18n.changeLanguage('en');
});

const plugins = async () => {
  const { PluginsSettingsPage } = await import('../plugins/PluginsSettingsPage');

  return mount('/settings/plugins', 'Sales', createElement(PluginsSettingsPage));
};

describe('Settings › Plugins', { timeout: 20_000 }, () => {
  it('says in words what the loyalty scopes let a plugin do', async () => {
    const container = await plugins();

    expect(container.textContent).toContain(
      'Read loyalty programmes and customers’ and companies’ points',
    );
    expect(container.textContent).toContain(
      'Give, spend and reverse loyalty points, and set tiers(new — needs approval)',
    );
  });

  it('says it in Mongolian too', async () => {
    const { i18n } = await import('~/i18n');

    await i18n.changeLanguage('mn');

    const container = await plugins();

    expect(container.textContent).toContain(
      'Лоялти хөтөлбөр, харилцагч болон байгууллагын оноог харах',
    );
    expect(container.textContent).toContain(
      'Лоялти оноо олгох, зарцуулах, буцаах, зэрэглэл тогтоох',
    );
  });
});
