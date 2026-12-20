// @vitest-environment happy-dom
import { lazy } from 'react';
import { describe, expect, it } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../lib/render-in-dom';
import { ListViewsProvider, type TViewTabsProps, ViewBar } from './ViewBar';

const render = setupDomRender();

let loaded: () => void = () => undefined;

/** The host's tabs, held back until the test lets them load. */
const Tabs = lazy(async () => {
  await new Promise<void>((resolve) => {
    loaded = resolve;
  });

  return {
    default: ({ allLabel }: TViewTabsProps) => (
      <>
        <button type="button" aria-current="page">
          {allLabel}
        </button>
        <button type="button">Open deals</button>
      </>
    ),
  };
});

const tabNames = (container: HTMLElement) =>
  [...container.querySelectorAll('button')].map((button) => button.textContent);

describe('ViewBar while the host loads its tabs', () => {
  it('shows "All …" alone, then only the host\'s tabs', async () => {
    const container = render(
      <ListViewsProvider views={{ Tabs, Changes: () => null }}>
        <ViewBar recordType="sales:deal" allLabel="All deals" />
      </ListViewsProvider>,
    );

    expect(tabNames(container)).toEqual(['All deals']);

    loaded();
    await actUntil(() => tabNames(container).includes('Open deals'));

    // No stand-in fading out beside them.
    expect(tabNames(container)).toEqual(['All deals', 'Open deals']);
  });
});
