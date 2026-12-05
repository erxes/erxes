// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { ConnectorIcon } from '../ConnectorIcon';

let root: Root | null = null;

beforeAll(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const render = (iconUrl: string | null) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(createElement(ConnectorIcon, { iconUrl, name: 'Zernio', size: 'lg' })));

  return container;
};

describe('a connector logo', () => {
  it('shows the logo and falls back to the plug when it fails to load', () => {
    const container = render('https://zernio.com/logo.png');
    const image = container.querySelector('img');

    expect(image?.getAttribute('src')).toBe('https://zernio.com/logo.png');
    expect(image?.getAttribute('referrerpolicy')).toBe('no-referrer');

    act(() => {
      image?.dispatchEvent(new Event('error'));
    });

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg.tabler-icon-plug-connected')).not.toBeNull();
  });

  it('never loads an SVG data URI, a script link or nothing', () => {
    ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'javascript:alert(1)', null].forEach((url) => {
      const container = render(url);

      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('svg.tabler-icon-plug-connected')).not.toBeNull();
      act(() => root?.unmount());
      root = null;
    });
  });
});
