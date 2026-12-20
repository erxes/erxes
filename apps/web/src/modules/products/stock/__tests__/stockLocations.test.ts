// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  callsTo,
  click,
  control,
  field,
  mount,
  refusal,
  serve,
  setUp,
  shows,
  typeText,
} from '~/modules/loyalty/__tests__/loyaltyHarness';
import { bodyFields, location, member, resetStock, serveUnits } from './stockHarness';

vi.mock('~/modules/auth/session', async () => {
  const loyalty = await import('~/modules/loyalty/__tests__/loyaltyHarness');
  const stock = await import('./stockHarness');

  return {
    useCan: () => (action: string) => stock.member.can(action),
    useSession: () => loyalty.SESSION,
  };
});

const SHELF = location();
const BACK_ROOM = location({ id: 'location-backroom1', name: 'Back room', code: null });

const COUNTER = location({
  id: 'location-counter01',
  branchId: null,
  departmentId: null,
  name: 'Counter',
  code: 'C-1',
});

const OLD = location({
  id: 'location-oldshelf',
  name: 'Old shelf',
  code: null,
  archivedAt: '2026-11-01T00:00:00.000Z',
});

const page = async (text: string) => {
  const { StockLocationsPage } = await import('../StockLocationsPage');

  return mount('/products/settings/stock-locations', text, createElement(StockLocationsPage));
};

/** Core lists the archived ones only when asked. */
const serveLocations = () => {
  serve();
  serveUnits();
  answers.set('GET /stock-locations', ({ query }) => ({
    data:
      query.get('archived') === 'true'
        ? [BACK_ROOM, OLD, SHELF, COUNTER]
        : [BACK_ROOM, SHELF, COUNTER],
  }));
};

const dialog = () => document.querySelector('[role="dialog"]');

const submit = () =>
  click(document.querySelector<HTMLElement>('[role="dialog"] button[type="submit"]') ?? undefined);

/** Opens the actions of the row that names `name` and picks `action`. */
const act = async (name: string, action: string) => {
  const row = [...document.querySelectorAll('li')].find((item) => item.textContent?.includes(name));

  await click(row?.querySelector<HTMLElement>('[aria-label="Location actions"]') ?? undefined);
  await vi.waitFor(() => expect(control(action, '[role="menuitem"]')).toBeDefined());
  await click(control(action, '[role="menuitem"]'));
};

beforeAll(() => setUp(import('../StockLocationsPage')), 30_000);

afterEach(resetStock);

describe('Products › Settings › Stock locations', { timeout: 20_000 }, () => {
  it('lists the shelves by place, and the archived ones on request', async () => {
    serveLocations();

    await page('Shelf A1');

    const headings = [...document.querySelectorAll('h3')].map((heading) => heading.textContent);

    expect(headings).toEqual(['Ulaanbaatar · Pharmacy', 'No branch']);
    expect(document.body.textContent).toContain('A-1Shelf A1');
    expect(document.body.textContent).not.toContain('Old shelf');

    await click(document.querySelector<HTMLElement>('[role="switch"]') ?? undefined);

    await shows('Old shelf');
    expect(callsTo('GET', '/stock-locations').at(-1)?.query.get('archived')).toBe('true');
    expect(
      [...document.querySelectorAll('li')].find((item) => item.textContent?.includes('Old shelf'))
        ?.textContent,
    ).toContain('Archived');
  });

  it('adds a location with its code, and closes once core keeps it', async () => {
    serveLocations();
    answers.set('POST /stock-locations', ({ body }) => ({ ...COUNTER, ...bodyFields(body) }));

    await page('Shelf A1');
    await click(control('Add location'));
    await typeText(field('Name'), 'Cold room');
    await typeText(field('Code'), 'CR-1');
    await submit();

    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(callsTo('POST', '/stock-locations')[0]?.body).toEqual({
      name: 'Cold room',
      code: 'CR-1',
      branchId: null,
      departmentId: null,
    });
  });

  it('says under the field when core finds the name or the code taken', async () => {
    serveLocations();
    answers.set('POST /stock-locations', ({ body }) =>
      bodyFields(body).code
        ? refusal(409, 'TAKEN', 'Taken', { field: 'code' })
        : refusal(409, 'TAKEN', 'Taken', { field: 'name' }),
    );

    await page('Shelf A1');
    await click(control('Add location'));
    await typeText(field('Name'), 'Back room');
    await typeText(field('Code'), 'A-1');
    await submit();

    await shows('Another location has this code.');

    await typeText(field('Code'), '');
    await submit();

    await shows('This branch and department already have a location with this name.');
    expect(dialog()).not.toBeNull();
  });

  it('edits a location’s name, its place fixed', async () => {
    serveLocations();
    answers.set(`PATCH /stock-locations/${SHELF.id}`, ({ body }) => ({
      ...SHELF,
      ...bodyFields(body),
    }));

    await page('Shelf A1');
    await act('Shelf A1', 'Edit location');

    await shows('Ulaanbaatar · Pharmacy. A location keeps its branch and department.');
    expect(field('Branch')).toBeNull();

    await typeText(field('Name'), 'Shelf A2');
    await submit();

    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(callsTo('PATCH', `/stock-locations/${SHELF.id}`)[0]?.body).toEqual({
      name: 'Shelf A2',
      code: 'A-1',
    });
  });

  it('says how much a location holds when core keeps it from being archived', async () => {
    serveLocations();
    answers.set(`POST /stock-locations/${SHELF.id}/archive`, () =>
      refusal(409, 'LOCATION_IN_USE', 'In use', { count: 10 }),
    );

    await page('Shelf A1');
    await act('Shelf A1', 'Archive');

    await shows('Could not archive the location');
    expect(document.body.textContent).toContain('Move the stock out first: it holds 10.');
  });

  it('archives an empty location and restores an archived one', async () => {
    serveLocations();
    answers.set(`POST /stock-locations/${BACK_ROOM.id}/archive`, () => ({
      ...BACK_ROOM,
      archivedAt: '2026-12-02T00:00:00.000Z',
    }));
    answers.set(`POST /stock-locations/${OLD.id}/restore`, () => ({ ...OLD, archivedAt: null }));

    await page('Back room');
    await act('Back room', 'Archive');
    await vi.waitFor(() =>
      expect(callsTo('POST', `/stock-locations/${BACK_ROOM.id}/archive`)).toHaveLength(1),
    );

    await click(document.querySelector<HTMLElement>('[role="switch"]') ?? undefined);
    await shows('Old shelf');
    await act('Old shelf', 'Restore');
    await vi.waitFor(() =>
      expect(callsTo('POST', `/stock-locations/${OLD.id}/restore`)).toHaveLength(1),
    );
  });

  it('shows a member without products.manage the locations, with no way to change them', async () => {
    serveLocations();
    member.can = () => false;

    await page('Shelf A1');

    expect(control('Add location')).toBeUndefined();
    expect(document.querySelector('[aria-label="Location actions"]')).toBeNull();
  });

  it('asks a member without products.manage to have the first one added', async () => {
    serve();
    serveUnits();
    member.can = () => false;
    answers.set('GET /stock-locations', () => ({ data: [] }));

    await page('No stock locations yet');

    expect(control('Add location')).toBeUndefined();
  });
});
