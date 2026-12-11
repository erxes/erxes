// @vitest-environment happy-dom
import type { AssistantPageAction } from '@erxes/core-contract';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  chat,
  chatButton,
  cardX,
  guide,
  guideText,
  panelShown,
  path,
  pressDim,
  pressInGuide,
  pressKey,
  pressOnPage,
  resizeTo,
  setCompaniesReady,
  setUp,
  sheetEnd,
  show,
  start,
  ticked,
  unmount,
  wait,
} from './tourHarness';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({
    user: { id: 'u1', fullName: 'Saraa Bold', username: null, email: 'saraa@example.com' },
    organization: { id: 'o1', country: 'MN' },
    permissions: [],
  }),
}));

const CUSTOMERS = '/contacts/customers';

const COMPANIES = '/contacts/companies';

const TOUR: AssistantPageAction = {
  kind: 'tour',
  title: 'Contacts tour',
  path: CUSTOMERS,
  steps: [
    { label: 'Customers', title: 'Your people' },
    { label: 'Companies', title: 'Open companies', advance: 'click' },
    { path: COMPANIES, label: 'Add Company', title: 'Add one' },
  ],
};

const point = (label: string): AssistantPageAction => ({
  kind: 'point',
  title: `Look at ${label}`,
  path: CUSTOMERS,
  label,
});

const toLastStep = async () => {
  await show(TOUR);
  setCompaniesReady(false);
  await start();
  await pressInGuide('Next');
  await pressOnPage('Companies');
};

const focused = () => document.activeElement?.textContent;

beforeAll(setUp, 60_000);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

describe('a tour over two pages', () => {
  it('walks with Next, waits for a press on a click step, and ends with Done', async () => {
    await show(TOUR);
    await start();
    expect(guideText()).toContain('Your people');
    expect(guideText()).toContain('Step 1 of 3');
    expect(guideText()).not.toContain('Back');
    expect(focused()).toBe('Next');

    await pressInGuide('Next');
    expect(guideText()).toContain('Click it');
    expect(guideText()).not.toContain('Next');
    expect(focused()).toBe('Companies');

    await pressOnPage('Companies');
    expect(path()).toBe(COMPANIES);
    expect(guideText()).toContain('Add one');

    await pressInGuide('Done');
    expect(guide()).toBeNull();
  });

  it('leaves one step in the browser history for one pressed link', async () => {
    await show(TOUR);
    await start();
    await pressInGuide('Next');
    await pressOnPage('Companies');
    await pressInGuide('Done');

    await pressOnPage('Browser back');
    expect(path()).toBe(CUSTOMERS);
  });

  it('goes back across pages', async () => {
    await show(TOUR);
    await start();
    await pressInGuide('Next');
    await pressOnPage('Companies');
    await pressInGuide('‹Back');

    expect(path()).toBe(CUSTOMERS);
    expect(guideText()).toContain('Open companies');
  });

  it('does not start again by itself when the app is drawn anew', async () => {
    await show(TOUR);
    await start();
    await pressKey('Escape');
    unmount();

    await show(TOUR);
    await wait();
    expect(guide()).toBeNull();
  });

  it('stays when the dim is pressed', async () => {
    await show(TOUR);
    await start();
    await pressDim();

    expect(guideText()).toContain('Your people');
  });
});

describe('the keyboard', () => {
  it('walks on with Enter and the right arrow, back with the left, and out with Escape', async () => {
    await show({ ...TOUR, steps: TOUR.steps?.slice(0, 2) });
    await start();
    document.body.focus();
    await pressKey('ArrowRight');
    expect(guideText()).toContain('Open companies');

    await pressKey('ArrowRight');
    expect(guideText()).toContain('Open companies');

    await pressKey('ArrowLeft');
    expect(guideText()).toContain('Your people');

    await pressKey('Escape');
    expect(guide()).toBeNull();
  });
});

describe('a point at one thing', () => {
  it('asks for a press on what can be pressed, and the press ends it', async () => {
    await show(point('Filter'));
    await start();
    expect(guideText()).toContain('Click it');

    await pressOnPage('Filter');
    expect(guide()).toBeNull();
  });

  it('takes Got it for what cannot be pressed', async () => {
    await show(point('Customers'));
    await start();
    expect(guideText()).not.toContain('Click it');

    await pressInGuide('Got it');
    expect(guide()).toBeNull();
  });

  it('goes away when the dim is pressed', async () => {
    await show(point('Filter'));
    await start();
    await pressDim();

    expect(guide()).toBeNull();
  });
});

describe('a point the member leaves', () => {
  it.each([
    ['while it still looks for its target', 300],
    ['once its target is known to be missing', 5500],
  ])('is not ticked %s', async (_, ms) => {
    await show(point('Not here'));
    await start();
    await wait(ms);
    await pressKey('Escape');

    expect(guide()).toBeNull();
    expect(ticked()).toBe(false);
  });

  it('is ticked after its target was shown', async () => {
    await show(point('Customers'));
    await start();
    await pressKey('Escape');

    expect(guide()).toBeNull();
    expect(ticked()).toBe(true);
  });
});

describe('a window resized during a tour', () => {
  it('moves the card to fit, though its target stayed where it was', async () => {
    await resizeTo(1400, 800);
    await show(point('Filter'));
    await start();
    expect(cardX()).toBe(760);

    await resizeTo(1000, 800);

    expect(cardX()).toBe(668);
  });
});

describe('a step whose target is not there', () => {
  it('waits in sight, and goes on when the target comes', async () => {
    await toLastStep();
    expect(guideText()).toContain('Finding it…');

    setCompaniesReady(true);
    await wait();
    expect(guideText()).toContain('Done');
  });

  it('says what is missing after a while, with a way back and a way out', async () => {
    await toLastStep();
    await wait(5500);
    expect(guideText()).toContain('Add Company isn’t on this page');

    await pressInGuide('‹Back');
    expect(guideText()).toContain('Open companies');

    await pressOnPage('Companies');
    await wait(5500);
    await pressInGuide('End');
    expect(guide()).toBeNull();
  });

  it('outlives the page drawing its target again after a long look', async () => {
    await toLastStep();
    setCompaniesReady(true);
    await wait(8000);
    setCompaniesReady(false);
    await wait(1000);
    expect(guideText()).toContain('Finding it…');

    setCompaniesReady(true);
    await wait();
    expect(guideText()).toContain('Done');
  });
});

describe('on a phone', () => {
  it.each([
    ['Filter', 'bottom'],
    ['Companies', 'top'],
  ])('keeps the card away from %s, at the %s', async (label, end) => {
    await show(point(label), { phone: true });
    await start();

    expect(sheetEnd()).toBe(end);
  });
});

describe('the assistant panel', () => {
  it('steps aside from what it covers and comes back when the tour ends', async () => {
    await show(point('Filter'), { panelOpen: true });
    await vi.waitFor(() => expect(panelShown()).toBe(true));
    await start();
    expect(panelShown()).toBe(false);
    expect(guideText()).toContain('Click it');

    await pressKey('Escape');
    expect(panelShown()).toBe(true);
  });

  it('stays beside a target it does not cover', async () => {
    await show(point('Customers'), { panelOpen: true });
    await vi.waitFor(() => expect(panelShown()).toBe(true));
    await start();

    expect(guide()).not.toBeNull();
    expect(panelShown()).toBe(true);
  });
});

describe('the chat card', () => {
  it('goes from Start to Running to Replay, without the page’s address', async () => {
    await show(TOUR);
    expect(chat()?.textContent).not.toContain(CUSTOMERS);
    expect(chat()?.textContent).toContain('3 steps');
    expect(chatButton()?.textContent).toBe('Start');

    await start();
    expect(chatButton()?.textContent).toBe('Running');
    expect(chatButton()?.disabled).toBe(true);

    await pressInGuide('Next');
    await pressOnPage('Companies');
    await pressInGuide('Done');
    expect(chatButton()?.textContent).toBe('Replay');

    await start();
    expect(path()).toBe(CUSTOMERS);
    expect(guideText()).toContain('Your people');
  });

  it('offers Start again after a tour the member left early', async () => {
    await show(TOUR);
    await start();
    await pressInGuide('End tour');

    expect(chatButton()?.textContent).toBe('Start');
  });
});
