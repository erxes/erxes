// @vitest-environment happy-dom
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../../lib/render-in-dom';
import { onScreenWidth, resizableScreen } from '../../../lib/__tests__/screen-width';
import { NavigationMenuLinkItem } from '../../navigation-menu/components/NavigationMenu';
import { AppLayout } from './AppLayout';

const render = setupDomRender();

/** The test app's addresses, as an app keeps its own. */
const paths = { posts: '/posts', tags: '/tags' };

const Page = () => <p data-page="">{useLocation().pathname}</p>;

const menuLink = (name = 'Tags') =>
  [...document.querySelectorAll('a')].find((link) => link.textContent === name);

const openMenu = () => {
  const button = document.querySelector<HTMLButtonElement>('button[aria-label="Open sidebar"]');

  act(() => button?.click());
};

describe('AppLayout on a phone', () => {
  let restore: (() => void) | undefined;

  beforeEach(() => {
    restore = onScreenWidth(375);
  });
  afterEach(() => restore?.());

  it('closes its menu when a link in it opens another page', async () => {
    render(
      <MemoryRouter initialEntries={[paths.posts]}>
        <AppLayout
          id="phone-menu-test"
          sidebar={<NavigationMenuLinkItem name="Tags" to={paths.tags} />}
        >
          <Page />
        </AppLayout>
      </MemoryRouter>,
    );

    openMenu();
    await actUntil(() => menuLink() !== undefined);
    expect(menuLink()).toBeDefined();

    act(() => menuLink()?.click());
    await actUntil(() => menuLink() === undefined);

    expect(document.querySelector('[data-page]')?.textContent).toBe(paths.tags);
    expect(menuLink()).toBeUndefined();
  });

  it('closes its menu when a link in it opens the page already shown', async () => {
    render(
      <MemoryRouter initialEntries={[paths.posts]}>
        <AppLayout
          id="phone-menu-same-page-test"
          sidebar={<NavigationMenuLinkItem name="Posts" to={paths.posts} />}
        >
          <Page />
        </AppLayout>
      </MemoryRouter>,
    );

    openMenu();
    await actUntil(() => menuLink('Posts') !== undefined);

    act(() => menuLink('Posts')?.click());
    await actUntil(() => menuLink('Posts') === undefined);

    expect(menuLink('Posts')).toBeUndefined();
  });
});

/** A page that keeps what was typed in it, as a form does until it is saved. */
const Draft = () => <input aria-label="Draft" defaultValue="" />;

const draft = () => document.querySelector<HTMLInputElement>('input[aria-label="Draft"]');

describe('AppLayout across the phone breakpoint', () => {
  it.each([
    ['narrowed to a phone', 1280, 375],
    ['widened from a phone', 375, 1280],
  ])('keeps the page and what was typed in it when %s', (_name, from, to) => {
    const screen = resizableScreen(from);

    try {
      render(
        <MemoryRouter initialEntries={[paths.posts]}>
          <AppLayout id={`breakpoint-test-${from}`} sidebar={<p>Menu</p>}>
            <Draft />
          </AppLayout>
        </MemoryRouter>,
      );

      const typed = draft();

      if (!typed) throw new Error('no draft field');

      typed.value = 'Unsaved words';

      act(() => screen.resize(to));

      expect(draft()).toBe(typed);
      expect(draft()?.value).toBe('Unsaved words');
    } finally {
      screen.restore();
    }
  });
});
