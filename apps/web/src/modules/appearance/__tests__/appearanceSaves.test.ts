// @vitest-environment happy-dom
import {
  type Appearance,
  AppearanceFrameColor,
  AppearanceLayout,
} from '@erxes/core-contract/authAppearance';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { AppearanceApp } from './appearanceHarness';

/** A reply the test sends by hand. */
type Held = { answer: () => void; path: string };

const DEFAULTS: Appearance = {
  layout: 'default',
  navPosition: 'start',
  frameColor: 'indigo',
  animate: true,
  startPage: null,
};

/** The account on the server, and the requests waiting for the test to answer them. */
const server = { stored: DEFAULTS, held: [] as Held[], holdReads: false, reads: 0 };

const session = () => ({
  user: { id: 'u1', email: 'owner@acme.test', role: 'owner', onboardedAt: null },
  organization: { id: 'o1', name: 'Acme' },
  permissions: [],
  hasPassword: true,
  appearance: server.stored,
});

/** The parts of a save these tests send. */
const Change = z.object({
  layout: AppearanceLayout.optional(),
  frameColor: AppearanceFrameColor.optional(),
});

const hold = (path: string, reply: () => Response) =>
  new Promise<Response>((resolve) => {
    server.held.push({ path, answer: () => resolve(reply()) });
  });

const answer = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/auth/me') {
    server.reads += 1;

    // The session as it is when the read reaches the server, not when it is answered.
    const body = session();

    return server.holdReads ? hold(pathname, () => Response.json(body)) : Response.json(body);
  }

  if (pathname === '/core/v1/auth/appearance') {
    const change = Change.parse(await request.json());

    return hold(pathname, () => {
      if (change.frameColor === 'plum') {
        return Response.json(
          { defined: false, code: 'INTERNAL_SERVER_ERROR', status: 500, message: 'Lost' },
          { status: 500 },
        );
      }

      server.stored = { ...server.stored, ...change };

      return Response.json(server.stored);
    });
  }

  return Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
};

/** Sends the held replies to the given paths, all in the same tick. */
const release = async (path: string, count = 1) => {
  const replies = server.held.filter((held) => held.path === path).slice(0, count);

  server.held = server.held.filter((held) => !replies.includes(held));
  await act(async () => {
    for (const reply of replies) reply.answer();
  });
};

/** Lets every reply already sent reach the page. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

let root: Root | undefined;

const shown = () => document.querySelector('output')?.textContent;

const click = async (label: string) => {
  const target = [...document.querySelectorAll('button')].find((b) => b.textContent === label);

  await act(async () => target?.click());
};

const render = async () => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(AppearanceApp),
      ),
    );
  });
  await vi.waitFor(() => expect(shown()).toBe('default indigo'));
};

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', answer);
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  Object.assign(server, { stored: DEFAULTS, held: [], holdReads: false, reads: 0 });
});

describe('saving the appearance', () => {
  it('ends on what the account holds when two saves settle together and one fails', async () => {
    await render();
    // The failing save goes first: settling together, each once saw the other still pending.
    await click('Plum');
    await click('Notch');
    expect(shown()).toBe('notch plum');

    const readsBefore = server.reads;

    await release('/core/v1/auth/appearance', 2);

    await vi.waitFor(() => expect(server.reads).toBe(readsBefore + 1));
    await vi.waitFor(() => expect(shown()).toBe('notch indigo'));
  });

  it('keeps a save made while the previous save’s session read is on its way', async () => {
    await render();
    server.holdReads = true;
    await click('Notch');
    await release('/core/v1/auth/appearance');
    // The read after the first save is on its way, holding the account without the next save.
    await vi.waitFor(() =>
      expect(server.held.map(({ path }) => path)).toEqual(['/core/v1/auth/me']),
    );

    await click('Forest');
    await release('/core/v1/auth/me');
    await settle();
    expect(shown()).toBe('notch forest');

    await release('/core/v1/auth/appearance');
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    await release('/core/v1/auth/me');

    await vi.waitFor(() => expect(shown()).toBe('notch forest'));
    expect(server.stored).toMatchObject({ layout: 'notch', frameColor: 'forest' });
  });
});
