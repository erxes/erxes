// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  links,
  listing,
  QPAY_SHOP,
  renderSettings,
  renderSettingsRoutes,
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

beforeAll(setUpSettings);

beforeEach(resetSettings);

afterEach(unmount);

describe('one integration’s page', () => {
  it('waits for core’s list before it opens an integration from its address', async () => {
    const answers: ((value: void) => void)[] = [];

    listing.ready = new Promise<void>((resolve) => {
      answers.push(resolve);
    });

    const container = await renderSettings('/settings/integrations/chat.meta', 'Tms');

    expect(window.location.pathname).toBe('/settings/integrations/chat.meta');

    for (const answer of answers) answer();

    await vi.waitFor(() =>
      expect(container.textContent).toContain('Conversations from Facebook pages'),
    );
    expect(window.location.pathname).toBe('/settings/integrations/chat.meta');
  });

  it('opens a plugin’s integration with its own tabs, not another of the plugin’s', async () => {
    const container = await renderSettings(
      '/settings/integrations/chat.zalo',
      'Zalo official accounts',
    );

    expect(container.querySelector('h1')?.textContent).toBe('Zalo');
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(0);
    expect(container.textContent).not.toContain('Conversations from Facebook pages');
  });

  it('opens an integration its plugin draws nothing for with core’s header alone', async () => {
    const container = await renderSettings(
      '/settings/integrations/chat.line',
      'LINE messages in your inbox.',
    );

    expect(container.querySelector('h1')?.textContent).toBe('LINE');
    expect(container.querySelectorAll('[role="tab"]')).toHaveLength(0);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('a plugin’s integration that connects through core’s', () => {
  it('has no tile: core’s tile shows its state and leads to core’s page', async () => {
    listing.joined = true;

    const container = await renderSettings('/settings/integrations', 'Facebook Pages');

    expect(container.textContent).not.toContain('Messenger');
    expect(pageLinks(container)).toEqual(
      expect.arrayContaining([
        [expect.stringContaining('Needs attention'), '/settings/integrations/facebook'],
      ]),
    );
    expect(pageLinks(container).map(([, href]) => href)).not.toContain(
      '/settings/integrations/chat.meta',
    );
  });

  it('shows its tabs and its state on core’s page, and its old address opens its tab there', async () => {
    listing.joined = true;

    const container = await renderSettings(
      '/settings/integrations/chat.meta?tab=app',
      'Facebook Pages',
    );

    expect(window.location.pathname).toBe('/settings/integrations/facebook');
    expect(window.location.search).toBe('?tab=chat.meta.app');
    await vi.waitFor(() => expect(container.textContent).toContain('App id and secret'));
    expect(container.querySelector('h1')?.textContent).toBe('Facebook Pages');
    expect(tab(container, 'Chat · Overview')).toBeDefined();
    expect(tab(container, 'Chat · Meta app')?.getAttribute('aria-selected')).toBe('true');

    await click(tab(container, 'Overview'));
    await vi.waitFor(() => expect(container.textContent).toContain('Used by'));
    expect(links(container)).toEqual(
      expect.arrayContaining([
        [
          expect.stringContaining('Needs attention'),
          '/settings/integrations/facebook?tab=chat.meta.overview',
        ],
      ]),
    );
  });
});

const tab = (container: Element, name: string) =>
  [...container.querySelectorAll('[role="tab"]')].find((item) =>
    item.textContent?.startsWith(name),
  );

const click = async (element: Element | null | undefined) => {
  await act(async () => {
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};

const pageLinks = (container: Element) =>
  links(container).filter(([, href]) => href?.startsWith('/settings/integrations/'));

/** The views in the rail beside the page, each with its count. */
const views = (container: Element) => [
  ...container.querySelectorAll('nav[aria-label="Integration lists"] button'),
];

const view = (container: Element, name: string) =>
  views(container).find((button) => button.textContent?.startsWith(name));

const sections = (container: Element) =>
  [...container.querySelectorAll('section h2')].map((title) => title.textContent);

describe('the integrations page', () => {
  it('lists the connected above every service, and each view shows its own alone', async () => {
    const container = await renderSettings('/settings/integrations', 'Messenger');

    expect(views(container).map(({ textContent }) => textContent)).toEqual([
      'All',
      'Connected1',
      'Social media1',
      'Messaging2',
      'Government1',
    ]);
    expect(view(container, 'All')?.getAttribute('aria-pressed')).toBe('true');
    expect(sections(container)).toEqual(['Connected', 'Social media', 'Messaging', 'Government']);

    await click(view(container, 'Connected'));
    await vi.waitFor(() => expect(sections(container)).toEqual(['Connected']));
    await vi.waitFor(() => expect(window.location.search).toBe('?view=connected'));
    expect(pageLinks(container)).toEqual([
      [expect.stringContaining('LINE'), '/settings/integrations/chat.line'],
    ]);

    await click(view(container, 'Government'));
    await vi.waitFor(() => expect(sections(container)).toEqual(['Government']));
    await vi.waitFor(() => expect(window.location.search).toBe('?category=government'));
  });

  it('searches the connected and every service at once', async () => {
    const container = await renderSettings('/settings/integrations?q=line', 'LINE');

    expect(sections(container)).toEqual(['Connected', 'Messaging']);
    expect(views(container).map(({ textContent }) => textContent)).toEqual([
      'All',
      'Connected1',
      'Messaging1',
    ]);

    unmount();

    const nothing = await renderSettings('/settings/integrations?q=zzz', 'No integrations match');

    expect(sections(nothing)).toEqual([]);
  });

  it('leads a new organisation from its empty Connected view back to every service', async () => {
    listing.nothingSetUp = true;

    const container = await renderSettings('/settings/integrations', 'Messenger');

    expect(sections(container)).not.toContain('Connected');
    expect(view(container, 'Connected')?.textContent).toBe('Connected0');

    await click(view(container, 'Connected'));
    await vi.waitFor(() => expect(container.textContent).toContain('Nothing is connected yet.'));
    expect(pageLinks(container)).toEqual([]);

    await click(
      [...container.querySelectorAll('button')].find(
        (button) => button.textContent === 'Browse integrations',
      ),
    );
    await vi.waitFor(() => expect(container.textContent).toContain('Messenger'));
    await vi.waitFor(() => expect(window.location.search).toBe(''));
  });
});

const SHOP_PAGE = `/settings/integrations/connections/${QPAY_SHOP.id}`;

const sidePanel = (container: Element) =>
  container.querySelector('[data-record-side-panel]:not([data-expanded])');

const labelled = (container: Element | null, label: string) =>
  [...(container?.querySelectorAll('button') ?? [])].find(
    (button) => button.getAttribute('aria-label') === label,
  );

describe('a connection’s own page', () => {
  it('opens at its address under Integrations, and leads back to the Integrations page', async () => {
    listing.qpay = true;

    const container = await renderSettingsRoutes(SHOP_PAGE, 'Stored encrypted. Never shown.');

    expect(links(container)).toEqual(
      expect.arrayContaining([['Integrations', '/settings/integrations']]),
    );
    expect(container.querySelector('[data-record-title]')?.textContent).toBe('Main shop');
    expect(sidePanel(container)).toBeNull();

    await click(labelled(container, 'Open in side panel'));
    await vi.waitFor(() => expect(window.location.pathname).toBe('/settings/integrations'));
    await vi.waitFor(() => expect(sections(container)).toContain('Connected'));
    await vi.waitFor(() =>
      expect(sidePanel(container)?.textContent).toContain('Stored encrypted. Never shown.'),
    );
    expect(sidePanel(container)?.textContent).toContain('Main shop');
  });

  it('opens from Connected beside the list, and its full view is its own address', async () => {
    listing.qpay = true;

    const container = await renderSettingsRoutes('/settings/integrations', 'Main shop');

    await click(
      [...container.querySelectorAll('button')].find((button) =>
        button.textContent?.startsWith('Main shop'),
      ),
    );
    await vi.waitFor(() =>
      expect(sidePanel(container)?.textContent).toContain('Stored encrypted. Never shown.'),
    );

    await click(labelled(sidePanel(container), 'Open full view'));
    await vi.waitFor(() => expect(window.location.pathname).toBe(SHOP_PAGE));
    await vi.waitFor(() =>
      expect(links(container)).toEqual(
        expect.arrayContaining([['Integrations', '/settings/integrations']]),
      ),
    );
    expect(sidePanel(container)).toBeNull();
    expect(container.textContent).toContain('Stored encrypted. Never shown.');
  });
});
