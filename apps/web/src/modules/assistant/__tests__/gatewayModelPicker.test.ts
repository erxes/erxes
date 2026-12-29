// @vitest-environment happy-dom
import type { AssistantProviderModels } from '@erxes/core-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { ModelPicker } from '../ModelPicker';
import { useModelRun } from '../useModelRun';

let canManage = true;

vi.mock('~/modules/auth/session', () => ({ useCan: () => () => canManage }));

type Thinking = AssistantProviderModels['models'][number]['thinking'];

const model = (
  id: string,
  recommended = false,
  name: string | null = null,
  thinking: Thinking = { kind: 'none', levels: [] },
) => ({
  id,
  family: '',
  recommended,
  name,
  thinking,
});

let saas = false;
let modelsResponse: AssistantProviderModels[] = [];

const handleFetch = (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/plan') {
    return Response.json({ saas, aiLocked: false, manageUrl: null });
  }

  if (pathname === '/core/v1/assistant/providers') {
    return Response.json({ data: [{ provider: 'erxes', label: 'erxes AI' }], locked: false });
  }

  if (pathname === '/core/v1/assistant/settings') {
    return Response.json({ codeMode: false, defaultProvider: null, defaultModel: null });
  }

  if (pathname === '/core/v1/assistant/models') {
    return Response.json({ data: modelsResponse });
  }

  return Response.json({ data: [] });
};

const Picker = () => {
  const state = useModelRun();

  return createElement(ModelPicker, { state, disabled: false });
};

const headings = () =>
  [...document.querySelectorAll('[cmdk-group-heading]')].map((heading) => heading.textContent);

const renderPicker = async () => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(
          I18nextProvider,
          { i18n },
          createElement(BrowserRouter, null, createElement(Picker)),
        ),
      ),
    );
  });

  return () => container.querySelector('button');
};

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', handleFetch);
  await i18nReady;
  await i18n.loadNamespaces(['assistant']);
});

beforeEach(() => {
  canManage = true;
  saas = false;
  modelsResponse = [
    {
      provider: 'erxes',
      label: 'erxes AI',
      error: null,
      models: [model('erxes-ai', true, 'erxes AI'), model('gemini-4-neon-high')],
    },
    { provider: 'erxes', label: 'Erxes Pool', error: null, models: [model('pool-fast')] },
  ];
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

describe('the model picker on erxes AI', () => {
  it('names each model by the gateway provider that serves it', async () => {
    const trigger = await renderPicker();

    await vi.waitFor(() => {
      expect(trigger()?.textContent).toBe('erxes AI');
      expect(trigger()?.disabled).toBe(false);
    });
    expect(trigger()?.querySelector('svg')).not.toBeNull();

    await act(async () => {
      trigger()?.click();
    });

    await vi.waitFor(() => expect(headings()).toEqual(['erxes AI', 'Erxes Pool']));

    expect([...document.querySelectorAll('[cmdk-item]')].map((item) => item.textContent)).toEqual([
      'erxes AI',
      'gemini-4-neon-high',
      'pool-fast',
      'Manage AI providers',
    ]);

    const poolFast = [...document.querySelectorAll('[cmdk-item]')].find(
      (item) => item.textContent === 'pool-fast',
    );

    await act(async () => {
      poolFast?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    await vi.waitFor(() => expect(trigger()?.textContent).toBe('Erxes Pool · pool-fast'));
  });

  it('hides the chevron and disables the trigger when only one model has no thinking levels on SaaS', async () => {
    saas = true;
    modelsResponse = [
      {
        provider: 'erxes',
        label: 'erxes AI',
        error: null,
        models: [model('erxes-ai', true, 'erxes AI', { kind: 'none', levels: [] })],
      },
    ];

    const trigger = await renderPicker();

    await vi.waitFor(() => {
      expect(trigger()?.textContent).toBe('erxes AI');
      expect(trigger()?.disabled).toBe(true);
    });
    expect(trigger()?.querySelector('svg')).toBeNull();
  });

  it('keeps the trigger enabled with a chevron when the single model has thinking levels or an error or manage access', async () => {
    saas = true;
    modelsResponse = [
      {
        provider: 'erxes',
        label: 'erxes AI',
        error: null,
        models: [
          model('erxes-ai', true, 'erxes AI', {
            kind: 'effort',
            levels: ['off', 'low', 'medium', 'high'],
          }),
        ],
      },
    ];

    const triggerWithThinking = await renderPicker();

    await vi.waitFor(() => {
      expect(triggerWithThinking()?.disabled).toBe(false);
      expect(triggerWithThinking()?.querySelector('svg')).not.toBeNull();
    });

    act(() => root?.unmount());
    document.body.innerHTML = '';

    modelsResponse = [{ provider: 'erxes', label: 'erxes AI', error: 'Gateway 500', models: [] }];

    const triggerWithError = await renderPicker();

    await vi.waitFor(() => {
      expect(triggerWithError()?.disabled).toBe(false);
      expect(triggerWithError()?.querySelector('svg')).not.toBeNull();
    });

    act(() => root?.unmount());
    document.body.innerHTML = '';

    saas = false;
    canManage = true;
    modelsResponse = [
      {
        provider: 'erxes',
        label: 'erxes AI',
        error: null,
        models: [model('erxes-ai', true, 'erxes AI', { kind: 'none', levels: [] })],
      },
    ];

    const triggerSelfHostedAdmin = await renderPicker();

    await vi.waitFor(() => {
      expect(triggerSelfHostedAdmin()?.disabled).toBe(false);
      expect(triggerSelfHostedAdmin()?.querySelector('svg')).not.toBeNull();
    });
  });
});
