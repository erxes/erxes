// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { UiReply } from '../ui/UiReply';

let root: Root | null = null;

beforeAll(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  await i18nReady;
  await i18n.loadNamespaces('assistant');
}, 30_000);

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const renderReply = async (text: string) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          MemoryRouter,
          null,
          createElement(UiReply, {
            text,
            state: { streaming: false, working: false, live: true, superseded: false },
            actions: { onAction: () => undefined, onAsk: () => undefined },
            stage: null,
          }),
        ),
      ),
    );
  });

  return container;
};

describe('A2UI Video component', () => {
  it('renders an inline video player with controls, caption badge, and download link', async () => {
    const container = await renderReply(
      [
        '<a2ui>',
        'surface("q4-video")',
        'root = Video("/core/v1/files/F123/download", "Q4 Brief", "18s · 16:9", "16:9")',
        '</a2ui>',
      ].join('\n'),
    );

    const video = container.querySelector('video');
    const link = container.querySelector('a[download]');

    expect(video).not.toBeNull();
    expect(video?.getAttribute('src')).toBe('/core/v1/files/F123/download');
    expect(video?.hasAttribute('controls')).toBe(true);
    expect(link?.getAttribute('href')).toBe('/core/v1/files/F123/download?download=1');
    expect(container.textContent).toContain('Q4 Brief');
    expect(container.textContent).toContain('18s · 16:9');
  });

  it('drops unsafe video URLs', async () => {
    const container = await renderReply(
      [
        '<a2ui>',
        'surface("bad-video")',
        'root = Video("javascript:alert(1)", "Unsafe")',
        '</a2ui>',
      ].join('\n'),
    );

    expect(container.querySelector('video')).toBeNull();
  });
});
