// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  control,
  field,
  masked,
  member,
  mount,
  program,
  refusal,
  reset,
  serve,
  setUp,
  shows,
  typeText,
} from './loyaltyHarness';

vi.mock('~/modules/auth/session', async () => {
  const harness = await import('./loyaltyHarness');

  return {
    useCan: () => (action: string) => harness.member.can(action),
    useSession: () => harness.SESSION,
  };
});

const page = async (path: string, text: string) => {
  const { ProgramPage } = await import('../programs/ProgramPage');

  return mount(
    path,
    text,
    createElement(
      Routes,
      null,
      createElement(Route, { path: '/settings/loyalty-programs', element: 'Programmes list' }),
      createElement(Route, {
        path: '/settings/loyalty-programs/new',
        element: createElement(ProgramPage),
      }),
      createElement(Route, {
        path: '/settings/loyalty-programs/:id',
        element: createElement(ProgramPage),
      }),
    ),
  );
};

/** Saves the programme form through its save bar. */
const save = async () => {
  const form = document.querySelector('form');

  await act(async () => form?.requestSubmit());
};

/** The `index`th box of a tier row labelled `label` ("Tier" or "From"). */
const tierBox = (label: string, index: number) =>
  document.querySelectorAll(`li [aria-label="${label}"]`)[index];

/** Types into the plugins picker and presses Enter, which picks the first match. */
const pick = async (input: Element | null, text: string) => {
  if (!(input instanceof HTMLInputElement)) throw new Error('Not a text box');

  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text);
    input.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }),
    );
  });
  await vi.waitFor(() => expect(control('Sales', '[role="option"]')).toBeDefined());
  await act(async () => {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
  });
};

/** Tiers by the points earned, Gold from 1,000, counted over the last year. */
const GOLD = program({
  id: 'program-gold-00001',
  name: 'Gold club',
  expiryMonths: 24,
  tiers: [
    { key: 'silver', name: 'Silver', minPoints: 0 },
    { key: 'gold', name: 'Gold', minPoints: 1000 },
  ],
  tierWindowMonths: 12,
});

const listing = () => answers.set('GET /loyalty/programs', () => ({ data: [GOLD] }));

beforeAll(() => setUp(import('../programs/ProgramPage')), 30_000);

afterEach(reset);

describe('a loyalty programme’s form', { timeout: 20_000 }, () => {
  it('says what to fix before a new programme saves, then sends it in minor units', async () => {
    serve();
    answers.set('GET /loyalty/programs', () => ({ data: [] }));
    answers.set('POST /loyalty/programs', () => program({ id: 'program-new-000001' }));
    await page('/settings/loyalty-programs/new', 'New programme');
    await masked();

    await typeText(field('Name'), 'Bonus points');
    await save();

    await shows('Enter what one point is worth, above 0.');
    expect(callsTo('POST', '/loyalty/programs')).toHaveLength(0);

    await typeText(field('One point is worth'), '1.5');
    await typeText(field('Points expire after'), '12');
    await save();

    await vi.waitFor(() => expect(callsTo('POST', '/loyalty/programs')).toHaveLength(1));
    expect(callsTo('POST', '/loyalty/programs')[0]?.body).toEqual({
      name: 'Bonus points',
      pointValue: 150,
      plugins: [],
      expiryMonths: 12,
      tiers: [],
      tierWindowMonths: null,
    });
    await vi.waitFor(() =>
      expect(window.location.pathname).toBe('/settings/loyalty-programs/program-new-000001'),
    );
  });

  it('lets the installed plugins it names use it', async () => {
    serve();
    answers.set('GET /plugins', () => ({
      data: [{ name: 'sales', manifest: { title: 'Sales' }, installation: { status: 'active' } }],
    }));
    answers.set('GET /loyalty/programs', () => ({ data: [] }));
    answers.set('POST /loyalty/programs', () => GOLD);
    await page('/settings/loyalty-programs/new', 'New programme');
    await masked();

    await typeText(field('Name'), 'Club');
    await typeText(field('One point is worth'), '1');
    await pick(field('Plugins'), 'sal');
    await save();

    await vi.waitFor(() => expect(callsTo('POST', '/loyalty/programs')).toHaveLength(1));
    expect(callsTo('POST', '/loyalty/programs')[0]?.body).toMatchObject({ plugins: ['sales'] });
  });

  it('wants a threshold on every tier that follows points, each above the one before', async () => {
    serve();
    answers.set('GET /loyalty/programs', () => ({ data: [] }));
    answers.set('POST /loyalty/programs', () => GOLD);
    await page('/settings/loyalty-programs/new', 'New programme');
    await masked();
    await typeText(field('Name'), 'Gold club');
    await typeText(field('One point is worth'), '1');

    await click(control('Add tier'));
    await click(control('Add tier'));
    await typeText(tierBox('Tier', 0), 'Silver');
    await typeText(tierBox('From', 0), '0');
    await typeText(tierBox('Tier', 1), 'Gold');
    await save();

    await shows('Enter the points earned this tier starts at.');

    await typeText(tierBox('From', 1), '0');
    await save();

    await shows('Start it above 0, where the tier before it starts.');
    expect(callsTo('POST', '/loyalty/programs')).toHaveLength(0);

    await typeText(tierBox('From', 1), '1000');
    await typeText(field('Count points earned in the last'), '6');
    await save();

    await vi.waitFor(() => expect(callsTo('POST', '/loyalty/programs')).toHaveLength(1));
    expect(callsTo('POST', '/loyalty/programs')[0]?.body).toMatchObject({
      tiers: [
        { key: 'silver', name: 'Silver', minPoints: 0 },
        { key: 'gold', name: 'Gold', minPoints: 1000 },
      ],
      tierWindowMonths: 6,
    });
  });

  it('drops the thresholds and the window when members and plugins set tiers', async () => {
    serve();
    listing();
    answers.set(`PATCH /loyalty/programs/${GOLD.id}`, () => GOLD);
    await page(`/settings/loyalty-programs/${GOLD.id}`, 'Gold club');
    await masked();
    expect(field('Count points earned in the last')).toHaveProperty('value', '12');

    await click(control('Members and plugins'));

    expect(field('Count points earned in the last')).toBeNull();
    expect(tierBox('From', 0)).toBeUndefined();
    expect(document.body.textContent).toContain('Members set an owner’s tier on their Points tab');

    await save();

    await vi.waitFor(() =>
      expect(callsTo('PATCH', `/loyalty/programs/${GOLD.id}`)).toHaveLength(1),
    );
    expect(callsTo('PATCH', `/loyalty/programs/${GOLD.id}`)[0]?.body).toEqual({
      tiers: [
        { key: 'silver', name: 'Silver', minPoints: null },
        { key: 'gold', name: 'Gold', minPoints: null },
      ],
      tierWindowMonths: null,
    });
  });

  it('sends only what changed, and puts a refusal on the field to fix', async () => {
    serve();
    listing();
    answers.set(`PATCH /loyalty/programs/${GOLD.id}`, () =>
      refusal(400, 'INVALID_INPUT', 'Input validation failed', {
        issues: [{ path: ['tiers', 1, 'minPoints'], message: 'minPoints rises from the lowest' }],
      }),
    );
    await page(`/settings/loyalty-programs/${GOLD.id}`, 'Gold club');
    await masked();

    await typeText(field('Name'), 'Gold members');
    await save();

    await vi.waitFor(() =>
      expect(callsTo('PATCH', `/loyalty/programs/${GOLD.id}`)).toHaveLength(1),
    );
    expect(callsTo('PATCH', `/loyalty/programs/${GOLD.id}`)[0]?.body).toEqual({
      name: 'Gold members',
    });
    await shows('minPoints rises from the lowest');
    await shows('Could not save the programme');
  });

  it('archives a programme once the member confirms what that stops', async () => {
    serve();

    // Core lists the programme as it is: archived once it was.
    let saved = GOLD;

    answers.set('GET /loyalty/programs', () => ({ data: [saved] }));
    answers.set(`POST /loyalty/programs/${GOLD.id}/archive`, () => {
      saved = { ...GOLD, archivedAt: '2026-12-02T08:00:00.000Z' };

      return saved;
    });
    await page(`/settings/loyalty-programs/${GOLD.id}`, 'Gold club');

    await click(control('Archive'));
    await shows('Archive “Gold club”?');
    await click(control('Confirm'));

    await vi.waitFor(() =>
      expect(callsTo('POST', `/loyalty/programs/${GOLD.id}/archive`)).toHaveLength(1),
    );
    await shows('Archived on Dec 2, 2026');
    expect(control('Save programme')).toBeUndefined();
    expect(field('Name')?.closest('fieldset')?.disabled).toBe(true);
    // The tier mode's choices are disabled themselves, so they read (and are checked) as such.
    expect(control('Points earned')).toHaveProperty('disabled', true);
    expect(control('Members and plugins')).toHaveProperty('disabled', true);
  });

  it('shows a member with loyalty.view the settings, read only', async () => {
    serve();
    member.can = (action) => action === 'loyalty.view';
    listing();
    await page(`/settings/loyalty-programs/${GOLD.id}`, 'Gold club');

    expect(document.body.textContent).toContain(
      'Changing it needs the “Add, change and archive loyalty programmes” permission.',
    );
    expect(control('Save programme')).toBeUndefined();
    expect(control('Archive')).toBeUndefined();
    expect(field('Name')?.closest('fieldset')?.disabled).toBe(true);
  });

  it('sends a member who can’t add programmes from New back to the list', async () => {
    serve();
    member.can = (action) => action === 'loyalty.view';

    await page('/settings/loyalty-programs/new', 'Programmes list');

    expect(window.location.pathname).toBe('/settings/loyalty-programs');
  });

  it('says when no programme has the address', async () => {
    serve();
    listing();

    await page('/settings/loyalty-programs/program-gone-00001', 'There is no loyalty programme');

    expect(document.querySelector('form')).toBeNull();
  });
});
