// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { ContactLink } from './ContactLink';
import type { MemberQueries } from '../pickers/members';
import type { ContactQueries } from './contacts';
import { type MemberCardProps, MemberLink, setMemberCard } from './MemberLink';
import { type RecordRef, RecordOpenerProvider } from './openRecord';

const contacts: ContactQueries = {
  customer: (id) => ({
    queryKey: ['customer', id],
    queryFn: async () => ({
      id,
      firstName: 'Bat',
      middleName: null,
      lastName: 'Dorj',
      primaryEmail: 'bat@example.mn',
      primaryPhone: null,
      avatarUrl: null,
    }),
  }),
  company: (id) => ({
    queryKey: ['company', id],
    queryFn: async () => {
      if (id === 'missing') throw new Error('Company not found');

      return {
        id,
        primaryName: null,
        primaryEmail: null,
        primaryPhone: '99112233',
        avatarUrl: null,
      };
    },
    retry: false,
  }),
};

let root: Root | undefined;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const render = async (node: ReactNode) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  const client = new QueryClient();

  await act(async () => {
    root?.render(createElement(QueryClientProvider, { client }, node));
  });
  await vi.waitFor(() => expect(container.querySelector('.animate-pulse')).toBeNull());

  return container;
};

const link = (contentType: 'core:customer' | 'core:company', contentId: string) =>
  createElement(ContactLink, { contentType, contentId, contacts });

const pageOf = ({ contentType, contentId }: RecordRef) => `/${contentType}/${contentId}`;

/** Inside erxes: web provides how records open. */
const inHost = (open: (record: RecordRef) => void, children: ReactNode) =>
  createElement(RecordOpenerProvider, { open }, children);

describe('ContactLink', () => {
  it('opens the customer through the host, named by its full name', async () => {
    const open = vi.fn<(record: RecordRef) => void>();
    const container = await render(inHost(open, link('core:customer', 'c1')));

    const button = container.querySelector('button');

    expect(button?.textContent).toContain('Bat Dorj');

    await act(async () => button?.click());

    expect(open).toHaveBeenCalledWith({ contentType: 'core:customer', contentId: 'c1' });
  });

  it('is a link to the record’s page, which Ctrl click leaves to the browser', async () => {
    const open = vi.fn<(record: RecordRef) => void>();

    const container = await render(
      createElement(RecordOpenerProvider, { open, hrefOf: pageOf }, link('core:customer', 'c1')),
    );

    const anchor = container.querySelector('a');

    expect(anchor?.getAttribute('href')).toBe('/core:customer/c1');

    await act(async () => {
      anchor?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    });

    expect(open).not.toHaveBeenCalled();

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });

    await act(async () => {
      anchor?.dispatchEvent(click);
    });

    expect(click.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledWith({ contentType: 'core:customer', contentId: 'c1' });
  });

  it('is only the name outside erxes', async () => {
    const container = await render(link('core:company', 'k1'));

    expect(container.querySelector('button, a')).toBeNull();
    expect(container.textContent).toContain('99112233');
  });

  it('says why a record can not be read', async () => {
    const container = await render(inHost(() => undefined, link('core:company', 'missing')));

    expect(container.querySelector('button')?.textContent).toContain('Company not found');
  });

  it('draws a hundred links whose customers arrive a few at a time', async () => {
    // Each answer lands in its own task, as a slow network delivers them.
    const arriving: ContactQueries = {
      ...contacts,
      customer: (id) => ({
        queryKey: ['customer', id],
        queryFn: () =>
          new Promise((resolve) => {
            setTimeout(
              () =>
                resolve({
                  id,
                  firstName: `Customer ${id}`,
                  middleName: null,
                  lastName: null,
                  primaryEmail: null,
                  primaryPhone: null,
                  avatarUrl: null,
                }),
              Number(id) % 7,
            );
          }),
      }),
    };

    const crashes: unknown[] = [];
    const container = document.createElement('div');

    document.body.append(container);
    root = createRoot(container, { onUncaughtError: (error) => crashes.push(error) });

    const links = Array.from({ length: 100 }, (_, index) =>
      createElement(ContactLink, {
        key: index,
        contentType: 'core:customer',
        contentId: String(index),
        contacts: arriving,
      }),
    );

    await act(async () => {
      root?.render(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          inHost(() => undefined, links),
        ),
      );
    });

    await vi.waitFor(() => {
      expect(crashes).toEqual([]);
      expect(container.querySelectorAll('button')).toHaveLength(100);
    });

    expect(container.querySelector('button')?.textContent).toContain('Customer 0');
  });
});

const members: MemberQueries = {
  team: {
    queryKey: ['team'],
    queryFn: async () => ({
      data: [
        {
          id: 'u1',
          email: 'saraa@acme.mn',
          fullName: 'Saraa Bat',
          username: null,
          avatarUrl: null,
          status: 'active',
        },
      ],
    }),
  },
  byIds: (ids) => ({ queryKey: ['members', ids], queryFn: async () => ({ data: [] }) }),
};

/** The host's card: it says whose it is, and its button closes it. */
const Card = ({ memberId, onClose }: MemberCardProps) =>
  createElement('button', { type: 'button', id: 'card', onClick: onClose }, `Card of ${memberId}`);

describe('MemberLink', () => {
  it("shows the host's card for the member, which can close itself", async () => {
    setMemberCard(Card);

    const container = await render(
      inHost(() => undefined, createElement(MemberLink, { memberId: 'u1', members })),
    );

    // Opening replaces the button, so it is looked up each time.
    const name = () => container.querySelector('button');

    expect(name()?.textContent).toContain('Saraa Bat');

    await act(async () => name()?.click());

    const card = document.querySelector<HTMLButtonElement>('#card');

    expect(card?.textContent).toBe('Card of u1');
    expect(name()?.getAttribute('aria-expanded')).toBe('true');

    await act(async () => card?.click());
    await vi.waitFor(() => expect(name()?.getAttribute('aria-expanded')).toBe('false'));
  });

  it('is only the name outside erxes', async () => {
    const container = await render(createElement(MemberLink, { memberId: 'u1', members }));

    expect(container.querySelector('button')).toBeNull();
    expect(container.textContent).toContain('Saraa Bat');
  });
});
