import { createStore } from 'jotai';
import { expect, it } from 'vite-plus/test';
import { setHotkeyScopeState } from './setHotkeyScopeState';
import { internalHotkeysEnabledScopesState } from './internal/internalHotkeysEnabledScopeState';

it('applies overrides and restores defaults without changing the active page', () => {
  const store = createStore();
  const enabled = () => store.get(internalHotkeysEnabledScopesState);
  store.set(setHotkeyScopeState, { scope: 'deals' });
  expect(enabled()).toEqual(['command-menu', 'command-menu-open', 'sidebar', 'deals']);
  store.set(setHotkeyScopeState, {
    scope: 'deals',
    customScopes: { commandMenu: false, sidebar: false, keyboardShortcuts: true },
  });
  expect(enabled()).toEqual(['command-menu-open', 'keyboard-shortcuts', 'deals']);
  store.set(setHotkeyScopeState, { scope: 'deals' });
  expect(enabled()).toEqual(['command-menu', 'command-menu-open', 'sidebar', 'deals']);
});
