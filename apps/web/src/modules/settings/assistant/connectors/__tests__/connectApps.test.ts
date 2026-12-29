// @vitest-environment happy-dom
import type { AppFormField } from '@erxes/core-contract/mcpApps';
import type { McpServer } from '@erxes/core-contract/mcpServers';
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  control,
  field,
  mount,
  reset,
  serve,
  setUp,
  shows,
  typeText,
} from '~/modules/loyalty/__tests__/loyaltyHarness';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => action === 'assistant.chat',
}));

const NOW = '2026-12-01T08:00:00.000Z';

const appOf = (slug: string, name: string) => ({
  slug,
  name,
  iconUrl: `https://logos.test/${slug}.svg`,
  category: 'Communication',
});

const GMAIL = appOf('gmail', 'Gmail');

const SLACK = appOf('slack', 'Slack');

const connector = (id: string, { category: _, ...app }: typeof GMAIL): McpServer => ({
  id,
  name: app.name,
  slug: app.slug,
  url: `https://apps.test/#${app.slug}`,
  transport: 'vault',
  auth: 'vault',
  status: 'active',
  ownerId: 'member-owner-00001',
  tools: [],
  apps: [app],
  toolsSyncedAt: NOW,
  lastError: null,
  iconUrl: app.iconUrl,
  createdAt: NOW,
  updatedAt: NOW,
  scope: 'personal',
  clientId: null,
  dynamicClient: false,
  serverApp: false,
  editable: true,
});

const list = (data: McpServer[]) =>
  answers.set('GET /mcp-servers', () => ({
    data,
    appsEnabled: true,
    popularApps: [GMAIL, SLACK],
  }));

const open = async (text: string) => {
  const { ConnectorsPage } = await import('../ConnectorsPage');

  return mount('/settings/assistant-connectors', text, createElement(ConnectorsPage));
};

/** The windows the page opened for apps' sign-ins. */
const popups: { closed: boolean; focus: () => void; close: () => void }[] = [];

const starts = () => callsTo('POST', '/mcp-apps/connect').map(({ body }) => body);

beforeAll(async () => {
  const { i18n } = await import('~/i18n');

  await setUp(i18n.loadNamespaces('assistant'), import('../ConnectorsPage'));
});

beforeEach(() => {
  serve();
  answers.set('GET /mcp-apps', () => ({ data: [GMAIL, SLACK] }));
  vi.stubGlobal('open', () => {
    const popup = {
      closed: false,
      focus: () => undefined,
      close: () => {
        popup.closed = true;
      },
    };

    popups.push(popup);

    return popup;
  });
});

afterEach(() => {
  reset();
  popups.length = 0;
});

describe('reconnecting an app', () => {
  it('names the connector picked, though another has its name', async () => {
    list(
      ['gmail-first', 'gmail-second'].map((id) => ({
        ...connector(id, GMAIL),
        status: 'needs_auth' as const,
      })),
    );
    answers.set('POST /mcp-apps/connect', () => ({
      kind: 'connected',
      server: connector('gmail-second', GMAIL),
    }));
    await open('Reconnect');

    const [, second] = [...document.querySelectorAll('button')].filter(
      ({ textContent }) => textContent === 'Reconnect',
    );

    await click(second);
    await shows('Gmail is connected');

    expect(starts()).toEqual([
      { slug: 'gmail', scope: 'personal', name: 'Gmail', reconnectId: 'gmail-second' },
    ]);
  });
});

const question = (name: string, type: AppFormField['type']): AppFormField => ({
  name,
  type,
  label: name,
  placeholder: '',
  options: type === 'select' ? [{ value: ' eu ', label: 'Europe' }] : [],
  optional: false,
});

/** Picks Gmail, which asks `fields` before it connects. */
const ask = async (...fields: AppFormField[]) => {
  list([]);
  answers.set('POST /mcp-apps/connect', () => ({
    kind: 'form',
    app: GMAIL,
    description: '',
    isOAuth: false,
    fields,
  }));
  await open('Gmail');
  await click(control('Gmail'));
  await shows('Connect Gmail');
};

const submit = () => act(async () => document.querySelector('form')?.requestSubmit());

describe('an app’s questions', () => {
  it('sends a secret and a choice exactly as given, and trims the rest', async () => {
    await ask(
      question('address', 'input'),
      question('secret', 'password'),
      question('region', 'select'),
      question('count', 'number'),
    );
    await typeText(field('address'), '  acme.test ');
    await typeText(field('secret'), '  pass word  ');
    await typeText(field('count'), '3');
    await click(document.querySelector<HTMLElement>('[role="combobox"]') ?? undefined);
    await vi.waitFor(() => expect(control('Europe', '[role="option"]')).toBeDefined());
    await click(control('Europe', '[role="option"]'));
    await submit();

    await vi.waitFor(() =>
      expect(starts().at(-1)).toMatchObject({
        formData: { address: 'acme.test', secret: '  pass word  ', region: ' eu ', count: 3 },
      }),
    );
  });

  it('takes a secret of spaces, but no empty one and no blank text', async () => {
    await ask(question('address', 'input'), question('secret', 'password'));
    await typeText(field('address'), '   ');
    await submit();
    await shows('Fill this in');
    expect(document.body.textContent?.match(/Fill this in/g)).toHaveLength(2);

    await typeText(field('secret'), '   ');
    await vi.waitFor(() =>
      expect(document.body.textContent?.match(/Fill this in/g)).toHaveLength(1),
    );
    await typeText(field('address'), 'acme');
    await submit();

    await vi.waitFor(() =>
      expect(starts().at(-1)).toMatchObject({ formData: { address: 'acme', secret: '   ' } }),
    );
  });
});

/** An answer core gives when the test says so. */
const later = () => {
  const waiting: ((answer: unknown) => void)[] = [];

  const promise = new Promise<unknown>((resolve) => {
    waiting.push(resolve);
  });

  return {
    promise,
    give: (answer: unknown) => act(async () => waiting.forEach((resolve) => resolve(answer))),
  };
};

describe('a sign-in given up', () => {
  it('leaves the next one alone when it ends late, and shows its connector', async () => {
    const gmail = later();
    const slack = later();

    list([]);
    answers.set('POST /mcp-apps/connect', ({ body }) => {
      const app = JSON.stringify(body).includes('gmail') ? GMAIL : SLACK;

      return { kind: 'oauth', app, url: `https://${app.slug}.test/`, ticket: app.slug };
    });
    answers.set('POST /mcp-apps/complete', ({ body }) =>
      JSON.stringify(body).includes('gmail') ? gmail.promise : slack.promise,
    );
    await open('Gmail');

    await click(control('Gmail'));
    await shows('Connecting Gmail…');
    await vi.waitFor(() => expect(callsTo('POST', '/mcp-apps/complete')).toHaveLength(1));
    await click(control('Cancel'));

    await click(control('Slack'));
    await shows('Connecting Slack…');

    list([connector('gmail-1', GMAIL)]);
    await gmail.give({ status: 'connected', server: connector('gmail-1', GMAIL) });

    await vi.waitFor(() => expect(control('Disconnect Gmail')).toBeDefined());
    expect(document.body.textContent).toContain('Connecting Slack…');
    expect(document.body.textContent).not.toContain('Gmail is connected');
    expect(popups.map(({ closed }) => closed)).toEqual([true, false]);

    await slack.give({ status: 'connected', server: connector('slack-1', SLACK) });
    await shows('Slack is connected');
    expect(popups.map(({ closed }) => closed)).toEqual([true, true]);
  });

  it('shows the connector of a form closed before core answered', async () => {
    const saved = later();

    await ask(question('secret', 'password'));
    answers.set('POST /mcp-apps/connect', () => saved.promise);
    await typeText(field('secret'), 'sk_1');
    await submit();
    await vi.waitFor(() => expect(starts()).toHaveLength(2));
    await click(control('Close'));

    list([connector('gmail-1', GMAIL)]);
    await saved.give({ kind: 'connected', server: connector('gmail-1', GMAIL) });
    await vi.waitFor(() => expect(control('Disconnect Gmail')).toBeDefined());
    expect(document.body.textContent).not.toContain('Gmail is connected');
  });
});
