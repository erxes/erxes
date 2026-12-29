// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  control,
  member,
  mount,
  refusal,
  reset,
  serve,
  setUp,
  shows,
} from '~/modules/loyalty/__tests__/loyaltyHarness';
import {
  appOf,
  connector,
  GMAIL,
  list,
  shared,
  SLACK,
  starts,
} from '../../assistant/connectors/__tests__/connectorsHarness';

vi.mock('~/modules/auth/session', async () => {
  const harness = await import('~/modules/loyalty/__tests__/loyaltyHarness');

  return {
    useCan: () => (action: string) => harness.member.can(action),
    useSession: () => harness.SESSION,
  };
});

const open = async (query: string, text: string) => {
  const { IntegrationsSettingsPage } = await import('../IntegrationsSettingsPage');

  return mount(`/settings/integrations${query}`, text, createElement(IntegrationsSettingsPage));
};

/** The app tiles whose name starts with `name`. */
const tiles = (name: string) =>
  [...document.querySelectorAll('section button')].filter(({ textContent }) =>
    textContent?.startsWith(name),
  );

const alerts = () => document.querySelectorAll('[role="alert"]');

beforeAll(async () => {
  const { i18n } = await import('~/i18n');

  await setUp(i18n.loadNamespaces('assistant'), import('../IntegrationsSettingsPage'));
});

beforeEach(() => {
  member.can = () => true;
  serve();

  // No service of core's is in the way.
  for (const path of ['/integrations', '/integrations/connections', '/secrets/holdings']) {
    answers.set(`GET ${path}`, () => ({ data: [] }));
  }
});

afterEach(reset);

describe('the organisation’s connectors on Integrations', () => {
  it('reconnects an app for everyone, and leaves a member’s own out', async () => {
    list([{ ...shared('slack-org', SLACK), status: 'needs_auth' }, connector('gmail-own', GMAIL)]);
    answers.set('POST /mcp-apps/connect', () => ({
      kind: 'connected',
      server: shared('slack-org', SLACK),
    }));
    await open('', 'Reconnect');

    expect(control('Disconnect Slack')).toBeDefined();
    expect(control('Disconnect Gmail')).toBeUndefined();

    await click(control('Reconnect'));
    await shows('Slack is connected');
    expect(starts()).toEqual([
      { slug: 'slack', scope: 'org', name: 'Slack', reconnectId: 'slack-org' },
    ]);
  });

  it('brings a custom MCP’s sign-in back here, and says how it went', async () => {
    list([
      {
        ...shared('wiki-org', appOf('wiki', 'Wiki')),
        transport: 'streamable_http',
        auth: 'oauth',
        status: 'needs_auth',
        apps: [],
      },
    ]);
    // Never answered, so the page stays: the sign-in opens in its place.
    answers.set('POST /mcp-servers/wiki-org/authorize', () => new Promise(() => undefined));
    await open('?connected=wiki-org', 'Wiki is connected');

    await click(control('Sign in'));
    await vi.waitFor(() =>
      expect(callsTo('POST', '/mcp-servers/wiki-org/authorize').map(({ body }) => body)).toEqual([
        { returnTo: '/settings/integrations' },
      ]),
    );
  });

  it('shows the first apps a search finds, and the rest in the Apps view', async () => {
    list([]);
    answers.set('GET /mcp-apps', () => ({
      data: [
        GMAIL,
        ...Array.from({ length: 15 }, (_, index) => appOf(`acme-${index}`, `Acme ${index}`)),
      ],
    }));
    await open('?q=acme', 'Show all 15 matching apps');

    expect(tiles('Acme')).toHaveLength(12);

    await click(control('Show all 15 matching apps'));
    await vi.waitFor(() => expect(tiles('Acme')).toHaveLength(15));
    await vi.waitFor(() => expect(window.location.search).toBe('?q=acme&view=apps'));

    await click(control('Popular'));
    await vi.waitFor(() => expect(tiles('Gmail')).toHaveLength(1));
    expect(tiles('Acme')).toHaveLength(0);
  });

  it('says in the All view that the catalog failed, keeps the rest, and loads it on a retry', async () => {
    list([shared('slack-org', SLACK)]);

    answers.set('GET /mcp-apps', () =>
      refusal(500, 'INTERNAL_SERVER_ERROR', 'The app catalog is down'),
    );
    await open('', 'The app catalog is down');

    expect(alerts()).toHaveLength(1);
    expect(control('Disconnect Slack')).toBeDefined();
    expect(tiles('Gmail')).toHaveLength(1);

    answers.set('GET /mcp-apps', () => ({ data: [GMAIL, SLACK] }));
    await click(control('Try again'));
    await shows('Browse all apps2');
    expect(alerts()).toHaveLength(0);
    expect(callsTo('GET', '/mcp-apps')).toHaveLength(2);
  });

  it('asks core for none when the member has no assistant to use them', async () => {
    member.can = (action) => action === 'integrations.manage';
    await open('?view=apps', 'All');

    expect(callsTo('GET', '/mcp-servers')).toEqual([]);
    expect(control('Custom MCP')).toBeUndefined();
    expect(document.body.textContent).not.toContain('Browse all apps');
    expect(alerts()).toHaveLength(0);
  });
});
