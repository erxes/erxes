// @vitest-environment happy-dom
import type { TAssistantAgentCardProps } from 'erxes-ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({ organization: { country: 'MN' }, permissions: [] }),
}));

const Icon = () => null;

const ItemCard = ({ instance }: TAssistantAgentCardProps) =>
  createElement('p', null, `Item card ${instance}`);

const BrokenCard = () => {
  throw new Error('card exploded');
};

/** What the shop plugin's `./config` gives its helper agent: its icon and card. */
const shop = { Card: ItemCard };

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({
    CONFIG: {
      name: 'shop',
      path: 'shop',
      assistantAgents: [{ key: 'helper', icon: Icon, Card: shop.Card }],
    },
  }),
}));

const SHOP = {
  name: 'shop',
  manifest: {
    title: 'Shop',
    version: '1.0.0',
    ui: { remote: 'shop_ui', entry: 'https://plugins.test/shop_ui.js' },
    agents: [{ key: 'helper', name: 'Helper', summary: 'Answers questions about an item' }],
  },
  installation: {
    status: 'active',
    statusReason: null,
    grantedScopes: ['agents:run'],
    installedAt: '2026-11-01T00:00:00.000Z',
  },
  requestedScopes: ['agents:run'],
  needsApproval: false,
};

/** The installed plugins core lists; a test may take the shop out. */
const registry: { plugins: unknown[] } = { plugins: [SHOP] };

/** The bodies `assistant.send` got. */
const sent: unknown[] = [];

const ANSWERS: Record<string, () => unknown> = {
  '/core/v1/plugins': () => ({ data: registry.plugins }),
  '/core/v1/assistant/providers': () => ({ data: [{ provider: 'openai' }] }),
  '/core/v1/assistant/settings': () => ({
    codeMode: false,
    defaultProvider: null,
    defaultModel: null,
  }),
  '/core/v1/assistant/models': () => ({
    data: [
      {
        provider: 'openai',
        error: null,
        models: [{ id: 'gpt-a', family: 'gpt', name: 'GPT A', recommended: true, thinking: null }],
      },
    ],
  }),
  '/core/v1/assistant/appearance': () => ({ body: 'circle', color: 'ink', expression: 'neutral' }),
  '/core/v1/assistant/threads': () => ({
    data: [],
    pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
  }),
};

const answer = async (input: RequestInfo | URL) => {
  const request = input instanceof Request ? input : new Request(String(input));
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/assistant/send') {
    sent.push(await request.json());

    return Response.json(
      {
        defined: true,
        code: 'AGENT_RUN_FAILED',
        status: 502,
        message: "shop's agent setup failed: it answered 404",
      },
      { status: 502 },
    );
  }

  const reply = ANSWERS[pathname];

  return reply
    ? Response.json(reply())
    : Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
};

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubEnv('PUBLIC_PLUGINS', 'shop_ui@https://plugins.test/shop_ui.js');
  vi.stubGlobal('fetch', answer);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await Promise.all([import('../AssistantPage'), import('../Conversation'), import('~/i18n')]);
}, 30_000);

beforeEach(() => {
  registry.plugins = [SHOP];
  shop.Card = ItemCard;
  sent.length = 0;
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

/** Core's full-page chat at `path`, once `text` shows. */
const openChat = async (path: string, text: string) => {
  const { i18n, i18nReady } = await import('~/i18n');
  const { AssistantPage } = await import('../AssistantPage');

  await i18nReady;
  await i18n.loadNamespaces('assistant');

  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  window.history.replaceState(null, '', path);

  const routes = createElement(
    Routes,
    null,
    createElement(Route, { path: '/assistant', element: createElement(AssistantPage) }),
  );

  await act(async () => {
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(
          I18nextProvider,
          { i18n },
          createElement(BrowserRouter, null, createElement(NuqsAdapter, null, routes)),
        ),
      ),
    );
  });
  await vi.waitFor(() => expect(container.textContent).toContain(text), { timeout: 4000 });

  return container;
};

const AGENT_LINK = '/assistant?agent=shop.helper&instance=item-1';

const composer = (container: HTMLElement) => container.querySelector('textarea');

const modelPicker = (container: HTMLElement) => container.querySelector('[aria-label^="Model:"]');

describe("a plugin's agent in core's chat", () => {
  it('opens from its link with its name, plugin, summary and card, and no model picker', async () => {
    const chat = await openChat(AGENT_LINK, 'Item card item-1');

    expect(chat.querySelector('h2')?.textContent).toBe('Helper');
    expect(chat.textContent).toContain('Shop');
    expect(chat.textContent).toContain('Answers questions about an item');
    expect(composer(chat)?.placeholder).toBe('Message Helper');
    expect(modelPicker(chat)).toBeNull();
  });

  it('sends the first message to the agent, without a model', async () => {
    const chat = await openChat(AGENT_LINK, 'Item card item-1');
    const textarea = composer(chat);

    if (!textarea) throw new Error('no composer');

    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');

      setValue?.set?.call(textarea, 'What is it made of?');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      textarea.form?.requestSubmit();
    });

    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      plugin: 'shop',
      agentKey: 'helper',
      instance: 'item-1',
      message: { parts: [{ type: 'text', text: 'What is it made of?' }] },
    });

    await vi.waitFor(() => expect(chat.textContent).toContain("Helper can't answer here"));
    expect(chat.textContent).not.toContain('setup failed');
  });

  it('keeps the chat working when the card throws', async () => {
    shop.Card = BrokenCard;

    const chat = await openChat(AGENT_LINK, 'Answers questions about an item');

    expect(chat.textContent).not.toContain('card exploded');
    expect(chat.querySelector('h2')?.textContent).toBe('Helper');
    expect(composer(chat)?.disabled).toBe(false);
  });

  it('says the agent is off, in place of the composer, when its plugin is uninstalled', async () => {
    registry.plugins = [{ ...SHOP, installation: null }];

    const chat = await openChat(AGENT_LINK, 'Helper is off');

    expect(composer(chat)).toBeNull();
  });

  it('keeps "New chat" a chat with the assistant, as it was', async () => {
    const chat = await openChat('/assistant', 'New chat');

    const newChat = [...chat.querySelectorAll('button')].find((button) =>
      button.textContent.includes('New chat'),
    );

    await act(async () => newChat?.click());
    await vi.waitFor(() => expect(chat.textContent).toContain('How can I help?'));

    expect(composer(chat)?.placeholder).toBe('Ask anything, @ to mention a record');
    expect(modelPicker(chat)).not.toBeNull();
    expect(chat.textContent).not.toContain('Shop');
  });
});
