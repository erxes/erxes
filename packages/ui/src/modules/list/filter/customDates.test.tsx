// @vitest-environment happy-dom
// @vitest-environment-options { "settings": { "device": { "prefersReducedMotion": "reduce" } } }
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createInstance } from 'i18next';
import { withNuqsTestingAdapter } from 'nuqs/adapters/testing';
import { act } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../../lib/render-in-dom';
import { ListFilter, type TListFilterField, useListFilterParams } from '../ListFilter';

const i18n = createInstance();

beforeAll(async () => {
  await i18n
    .use(initReactI18next)
    .init({ lng: 'en', resources: {}, interpolation: { escapeValue: false } });
});

const renderInDom = setupDomRender();

const CREATED = { path: 'subject.createdAt', label: 'Created', type: 'date' } as const;

const Params = () => <output>{useListFilterParams().filter}</output>;

/** The list's filter bar on an address of its own, with the filter it asks the API for. */
const render = (field: TListFilterField, filter?: unknown) => {
  const Address = withNuqsTestingAdapter({
    searchParams: filter ? { advanced: JSON.stringify(filter) } : {},
    hasMemory: true,
  });

  const container = renderInDom(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={i18n}>
        <Address>
          <ListFilter id="deals" fields={[field]} />
          <Params />
        </Address>
      </I18nextProvider>
    </QueryClientProvider>,
  );

  const asked = (): unknown => {
    const text = container.querySelector('output')?.textContent;

    return text ? JSON.parse(text) : null;
  };

  return { container, asked };
};

const named = (name: RegExp) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="option"]')].find((item) =>
    name.test(item.getAttribute('aria-label') ?? item.textContent ?? ''),
  );

/** Clicks what has the name, once it is there. */
const press = async (name: RegExp) => {
  await actUntil(() => named(name) !== undefined);
  await act(async () => named(name)?.click());
};

/** The shown month's day of that number; a month's first week also holds the last one's days. */
const dayOf = (number: number) =>
  document.querySelector<HTMLElement>(
    `[data-day$="-${String(number).padStart(2, '0')}"]:not([data-outside])`,
  );

/** Clicks a day of the month the calendar shows, once it is there, and returns its date. */
const pickDay = async (number: number) => {
  await actUntil(() => dayOf(number) !== null);

  const day = dayOf(number);

  await act(async () => day?.querySelector('button')?.click());

  return day?.dataset.day;
};

const betweenDays = (from: string | undefined, to: string | undefined) => ({
  match: 'all',
  rules: [
    {
      match: 'all',
      rules: [
        { path: CREATED.path, op: 'gte', value: from },
        { path: CREATED.path, op: 'lte', value: to },
      ],
    },
  ],
});

// The bar, its editors and the calendar each load on first use, so a busy machine needs longer.
describe('custom dates in a date filter', { timeout: 30_000 }, () => {
  it('opens the calendar for a new filter, which joins once both days are picked', async () => {
    const { container, asked } = render(CREATED);

    await press(/^Filter/);
    await press(/^Created$/);
    await press(/^Custom dates…$/);

    const from = await pickDay(10);

    expect(asked()).toBeNull();

    const to = await pickDay(16);

    expect(asked()).toEqual(betweenDays(from, to));
    expect(from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(container.textContent).toContain('is between');
  });

  it('changes a filter already on the list, which stays as it was until both days are picked', async () => {
    const lastMonth = {
      match: 'all',
      rules: [{ path: CREATED.path, op: 'within_last', value: { amount: 30, unit: 'days' } }],
    };

    const { asked } = render(CREATED, lastMonth);

    await press(/^Created: 30 days$/);
    await press(/^Custom dates…$/);

    const from = await pickDay(3);

    expect(asked()).toEqual(lastMonth);

    const to = await pickDay(20);

    expect(asked()).toEqual(betweenDays(from, to));
  });

  it.each([
    ['a birthday, which comes every year', CREATED, 'anniversary_within'],
    [
      'a relation’s date, which a "between" would split from its "where"',
      {
        ...CREATED,
        path: 'subject.related.sales.deals.last.createdAt',
        relation: { label: 'Deals', fields: [] },
      },
      'within_last',
    ],
  ])('leaves the calendar out for %s', async (_, field, op) => {
    render(field, {
      match: 'all',
      rules: [{ path: field.path, op, value: { amount: 30, unit: 'days' } }],
    });

    await press(/^Created: 30 days$/);
    await actUntil(() => named(/^7 days$/) !== undefined);

    expect(named(/^7 days$/)).toBeDefined();
    expect(named(/^Custom dates…$/)).toBeUndefined();
  });
});
