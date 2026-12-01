// @vitest-environment happy-dom
import { act } from 'react';
import { getDefaultStore } from 'jotai';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { recordOpenModeState } from '~/modules/side-panel/useSidePanel';
import {
  address,
  button,
  click,
  panel,
  render,
  setUpPlugins,
  unmount,
} from './pluginRecordHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({
    CONFIG: (await import('./pluginRecordHarness')).CONFIGS[id],
  }),
}));

beforeAll(setUpPlugins);

afterEach(() => {
  unmount();
  getDefaultStore().set(recordOpenModeState, 'panel');
});

/** Goes to `url` as a link outside the panel's opens does. */
const visit = (url: string) => {
  window.history.pushState(null, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

const fullScreen = () => getDefaultStore().set(recordOpenModeState, 'page');

describe('records set to open full screen', () => {
  it('opens a record clicked in a list on its own page', async () => {
    fullScreen();

    const container = await render('/stark');

    await vi.waitFor(() => expect(button(container, 'Open d1')).toBeDefined());
    await click(button(container, 'Open d1'));

    await vi.waitFor(() => expect(address(container)).toBe('/stark/items/d1'));
    await vi.waitFor(() => expect(container.textContent).toContain('d1 on its page'));
  });

  it('opens the clicked record’s page while another record’s panel is open', async () => {
    fullScreen();

    const container = await render('/stark?panel=/detail/stark:item/d1');

    await vi.waitFor(() => expect(panel(container)).toContain('d1 in the panel'));
    await click(button(container, 'Open d2'));

    await vi.waitFor(() => expect(address(container)).toBe('/stark/items/d2'));
    await vi.waitFor(() => expect(container.textContent).toContain('d2 on its page'));
  });

  it('opens the last of two quick clicks on its page', async () => {
    fullScreen();

    const container = await render('/stark');

    await vi.waitFor(() => expect(button(container, 'Open d1')).toBeDefined());
    await act(async () => {
      button(container, 'Open d1')?.click();
      button(container, 'Open d2')?.click();
    });

    await vi.waitFor(() => expect(address(container)).toBe('/stark/items/d2'));
  });

  it('drops an open the panel left before it landed, so a later visit stays in the panel', async () => {
    fullScreen();

    const container = await render('/stark?panel=/detail/stark:item/d1');

    await vi.waitFor(() => expect(panel(container)).toContain('d1 in the panel'));
    // A link moves the panel elsewhere before the open of d2 lands.
    await act(async () => {
      button(container, 'Open d2')?.click();
      visit('/stark?panel=/detail/stark:contract/k1');
    });
    await vi.waitFor(() =>
      expect(address(container)).toBe('/stark?panel=/detail/stark:contract/k1'),
    );

    await act(async () => visit('/stark?panel=/detail/stark:item/d2'));

    await vi.waitFor(() => expect(panel(container)).toContain('d2 in the panel'));
    expect(address(container)).toBe('/stark?panel=/detail/stark:item/d2');
  });

  it('keeps a record linked to in its panel', async () => {
    fullScreen();

    const container = await render('/stark?panel=/detail/stark:item/d1');

    await vi.waitFor(() => expect(panel(container)).toContain('d1 in the panel'));
    expect(address(container)).toBe('/stark?panel=/detail/stark:item/d1');
  });
});

describe('records set to open in the side panel', () => {
  it('opens a record clicked in a list beside it', async () => {
    const container = await render('/stark');

    await vi.waitFor(() => expect(button(container, 'Open d1')).toBeDefined());
    await click(button(container, 'Open d1'));

    await vi.waitFor(() => expect(panel(container)).toContain('d1 in the panel'));
    expect(address(container)).toBe('/stark?panel=/detail/stark:item/d1');
  });
});
