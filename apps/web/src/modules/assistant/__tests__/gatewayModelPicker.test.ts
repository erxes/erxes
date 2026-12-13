// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { ModelPicker } from '../ModelPicker';
import { useModelRun } from '../useModelRun';

vi.mock('~/modules/auth/session', () => ({ useCan: () => () => true }));

const model = (id: string, recommended = false, name: string | null = null) => ({
  id,
  family: '',
  recommended,
  name,
  thinking: null,
});

const handleFetch = (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/assistant/providers') {
    return Response.json({ data: [{ provider: 'erxes', label: 'erxes AI' }], locked: false });
  }

  if (pathname === '/core/v1/assistant/settings') {
    return Response.json({ codeMode: false, defaultProvider: null, defaultModel: null });
  }

  if (pathname === '/core/v1/assistant/models') {
    return Response.json({
      data: [
        {
          provider: 'erxes',
          label: 'Erxes AI',
          error: null,
          models: [model('erxes-ai', true, 'Erxes AI'), model('gemini-4-neon-high')],
        },
        { provider: 'erxes', label: 'Erxes Pool', error: null, models: [model('pool-fast')] },
      ],
    });
  }

  return Response.json({ data: [] });
};

const Picker = () => {
  const state = useModelRun();

  return createElement(ModelPicker, { state, disabled: false });
};

const headings = () =>
  [...document.querySelectorAll('[cmdk-group-heading]')].map((heading) => heading.textContent);

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', handleFetch);
  await i18nReady;
  await i18n.loadNamespaces(['assistant']);
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

describe('the model picker on erxes AI', () => {
  it('names each model by the gateway provider that serves it', async () => {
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

    const trigger = () => container.querySelector('button');

    await vi.waitFor(() => expect(trigger()?.textContent).toBe('Erxes AI'));

    await act(async () => {
      trigger()?.click();
    });

    await vi.waitFor(() => expect(headings()).toEqual(['Erxes AI', 'Erxes Pool']));

    expect([...document.querySelectorAll('[cmdk-item]')].map((item) => item.textContent)).toEqual([
      'Erxes AI',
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
});
