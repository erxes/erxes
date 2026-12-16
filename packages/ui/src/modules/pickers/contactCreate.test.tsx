// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { settle, setupPageRender } from '../../lib/render-page';
import { type HostSession, HostSessionProvider } from '../../utils/session';
import { Filter } from '../filter/components/Filter';
import type { ContactSearchQueries } from '../records/contacts';
import { RecordOpenerProvider } from '../records/openRecord';
import { SelectCompany, SelectCustomer } from './SelectContacts';

const page = setupPageRender();

const contacts: ContactSearchQueries = {
  customers: () => ({ queryKey: ['customers'], queryFn: async () => ({ data: [] }) }),
  companies: () => ({ queryKey: ['companies'], queryFn: async () => ({ data: [] }) }),
};

const sessionWith = (permissions: string[]): HostSession => ({
  user: { id: 'u1', email: 'a@b.mn', fullName: 'Bold', username: null, avatarUrl: null },
  organization: {
    id: 'o1',
    name: 'Org',
    country: null,
    currency: 'MNT',
    currencies: [],
    timezone: 'Asia/Ulaanbaatar',
  },
  permissions,
});

type OpenNew = (
  type: string,
  defaults?: Record<string, unknown>,
  onCreated?: (id: string) => void,
) => void;

/** Inside erxes: a member with `permissions`, records opening through `openNew`. */
const inErxes = (node: ReactNode, openNew: OpenNew, permissions = ['contacts.create']) => (
  <HostSessionProvider session={sessionWith(permissions)}>
    <RecordOpenerProvider open={() => undefined} openNew={openNew}>
      {node}
    </RecordOpenerProvider>
  </HostSessionProvider>
);

const rows = () => [...document.querySelectorAll('[cmdk-item]')].map((item) => item.textContent);

const openField = async (container: HTMLElement) => {
  act(() => container.querySelector('button')?.click());
  await settle();
};

describe("a contact picker's create row", () => {
  it('opens a new customer last in the list and picks it once saved', async () => {
    const openNew = vi.fn<OpenNew>();
    const onValueChange = vi.fn<(value: string | string[] | undefined) => void>();

    const container = page(
      inErxes(
        <SelectCustomer.Field
          creatable
          contacts={contacts}
          value={undefined}
          onValueChange={onValueChange}
        />,
        openNew,
      ),
    );

    await openField(container);
    expect(rows().at(-1)).toBe('New customer');

    act(() => document.querySelector<HTMLElement>('[cmdk-item][data-value="__create__"]')?.click());
    await settle();

    expect(openNew).toHaveBeenCalledWith('core:customer', {}, expect.any(Function));
    // The list closes; the saved customer is picked.
    expect(rows()).toEqual([]);

    act(() => openNew.mock.calls[0]?.[2]?.('c9'));
    expect(onValueChange).toHaveBeenCalledWith('c9');
  });

  it('opens a new company from the company picker', async () => {
    const openNew = vi.fn<OpenNew>();

    const container = page(
      inErxes(<SelectCompany.Field creatable contacts={contacts} value={undefined} />, openNew),
    );

    await openField(container);
    expect(rows().at(-1)).toBe('New company');

    act(() => document.querySelector<HTMLElement>('[cmdk-item][data-value="__create__"]')?.click());
    expect(openNew).toHaveBeenCalledWith('core:company', {}, expect.any(Function));
  });

  it('is not there unless the page asks for it', async () => {
    const container = page(
      inErxes(<SelectCustomer.Field contacts={contacts} value={undefined} />, vi.fn<OpenNew>()),
    );

    await openField(container);
    expect(document.querySelector('[cmdk-input]')).not.toBeNull();
    expect(rows()).toEqual([]);
  });

  it('is not there for a member who may not add contacts', async () => {
    const container = page(
      inErxes(
        <SelectCustomer.Field creatable contacts={contacts} value={undefined} />,
        vi.fn<OpenNew>(),
        [],
      ),
    );

    await openField(container);
    expect(document.querySelector('[cmdk-input]')).not.toBeNull();
    expect(rows()).toEqual([]);
  });

  it('is not there outside erxes, where nothing opens a draft', async () => {
    page(<SelectCustomer.Content creatable contacts={contacts} value={undefined} />);
    await settle();

    expect(document.querySelector('[cmdk-input]')).not.toBeNull();
    expect(rows()).toEqual([]);
  });

  it('is not there in a filter, which only picks', async () => {
    page(
      inErxes(
        <Filter id="tr">
          <SelectCustomer.FilterBar
            creatable
            filterKey="customerId"
            label="Customer"
            contacts={contacts}
          />
        </Filter>,
        vi.fn<OpenNew>(),
      ),
      '?customerId=c1',
    );
    await settle();

    act(() => {
      [...document.querySelectorAll<HTMLElement>('button')]
        .find((button) => button.textContent?.includes('c1'))
        ?.click();
    });
    await settle();

    expect(document.querySelector('[cmdk-input]')).not.toBeNull();
    expect(rows()).toEqual([]);
  });
});
