// @vitest-environment happy-dom
import { createStore } from 'jotai';
import { expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { stored } from '../lib/stored';
import { sidebarPanelOpenState } from './sidebarPanelState';
import { themeState } from './themeState';

it('stores the theme and sidebar choices independently across page loads', () => {
  const store = createStore();

  expect(store.get(themeState)).toBe('system');
  expect(store.get(sidebarPanelOpenState)).toBe(true);
  store.set(themeState, 'dark');
  store.set(sidebarPanelOpenState, false);

  // Read through fresh atoms so the assertions cannot pass from the first store cache.
  const next = createStore();
  const theme = stored({ key: 'erxes:ui:theme', schema: z.string(), initial: 'system' });
  const sidebar = stored({ key: 'erxes:ui:sidebar-open', schema: z.boolean(), initial: true });

  expect(next.get(theme)).toBe('dark');
  expect(next.get(sidebar)).toBe(false);
});
