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

let thinking: { kind: string; levels: string[] } = {
  kind: 'effort',
  levels: ['off', 'low', 'medium', 'high'],
};

const handleFetch = (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/assistant/providers') {
    return Response.json({ data: [{ provider: 'erxes-ai', label: 'erxes AI' }], locked: true });
  }

  if (pathname === '/core/v1/assistant/settings') {
    return Response.json({ codeMode: false, defaultProvider: null, defaultModel: null });
  }

  if (pathname === '/core/v1/assistant/models') {
    return Response.json({
      data: [
        {
          provider: 'erxes-ai',
          label: 'erxes AI',
          error: null,
          models: [
            {
              id: 'erxes-ai',
              family: '',
              recommended: true,
              name: 'erxes AI',
              thinking,
            },
          ],
        },
      ],
    });
  }

  return Response.json({ data: [] });
};

const Picker = () => {
  const state = useModelRun();

  return createElement(ModelPicker, { state, disabled: false });
};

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

describe('the model picker on a server locked to one model', () => {
  it('shows erxes AI without an off thinking level and opens on the thinking slider alone', async () => {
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

    await vi.waitFor(() => {
      expect(trigger()?.textContent).toBe('erxes AI');
      expect(trigger()?.disabled).toBe(false);
    });
    expect(trigger()?.getAttribute('aria-label')).toBe('Model: erxes AI');

    await act(async () => {
      trigger()?.click();
    });

    await vi.waitFor(() =>
      expect(document.querySelector('[aria-label="Thinking: Off"]')).not.toBeNull(),
    );
    expect(document.body.textContent).toContain('Thinking');
    expect(document.body.textContent).not.toContain('Find a model');
    expect(document.body.textContent).not.toContain('Manage AI providers');
    expect(document.querySelector('[cmdk-input], [role="combobox"]')).toBeNull();
  });

  it('disables the trigger and hides the chevron when the locked model has no thinking levels', async () => {
    thinking = { kind: 'none', levels: [] };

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

    await vi.waitFor(() => {
      expect(trigger()?.textContent).toBe('erxes AI');
      expect(trigger()?.disabled).toBe(true);
    });
    expect(trigger()?.querySelector('svg')).toBeNull();
  });
});
