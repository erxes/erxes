// @vitest-environment happy-dom
import {
  type AssistantAllowance,
  type AssistantChange,
  ChangeDecision,
} from '@erxes/core-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { cardRowOf } from '../cardRows';
import type { TranscriptRow } from '../transcriptRows';

const ROWS: TranscriptRow[] = [{ kind: 'approval', key: 'call', changeId: 'one' }];

const FAILS = 'The tag is gone';

const change = (id: string, over: Partial<AssistantChange> = {}): AssistantChange => ({
  id,
  threadId: 'thread-1',
  title: `Delete ${id}`,
  summary: 'Delete a tag',
  effect: 'permanent',
  facts: [{ label: 'Tags', value: `Tag of ${id}` }],
  status: 'waiting',
  createdAt: '2026-12-01T10:00:00.000Z',
  error: null,
  canUndo: false,
  ...over,
});

/** What the server keeps: the thread's changes and what may run without asking. */
let changes: AssistantChange[] = [];
let allowed: AssistantAllowance[] = [];
let decided: unknown[] = [];

const DECIDED: Record<ChangeDecision, Partial<AssistantChange>> = {
  approve: { status: 'done' },
  always: { status: 'failed', error: FAILS },
  decline: { status: 'declined' },
};

const Decision = z.object({ decision: ChangeDecision });

const answer = async (input: RequestInfo | URL) => {
  const request = input instanceof Request ? input : new Request(input);
  const { pathname } = new URL(request.url);

  if (pathname.endsWith('/decision')) {
    const { decision } = Decision.parse(await request.json());

    decided.push(decision);
    changes = changes.map((row) => ({ ...row, ...DECIDED[decision] }));

    return Response.json(changes[0]);
  }

  if (pathname.endsWith('/undo')) {
    changes = changes.map((row) =>
      row.canUndo ? { ...row, status: 'undone', canUndo: false } : row,
    );

    return Response.json({ undone: 1, failed: [] });
  }

  if (request.method === 'DELETE') {
    allowed = [];

    return Response.json({ ok: true });
  }

  return Response.json({ data: pathname.endsWith('/allowances') ? allowed : changes });
};

let root: Root | undefined;

const tell = vi.fn<(text: string) => void>();

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', answer);
  await Promise.all([
    import('../changes/ApprovalRow'),
    import('../changes/UndoRow'),
    import('../changes/AllowedChanges'),
    import('~/i18n'),
  ]);
}, 30_000);

beforeEach(() => {
  changes = [change('one')];
  allowed = [];
  decided = [];
  tell.mockClear();
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const show = async (element: ReactElement) => {
  const { i18n, i18nReady } = await import('~/i18n');
  const { ChangesContext } = await import('../changes/useChanges');

  await i18nReady;
  await i18n.loadNamespaces(['assistant']);

  const container = document.createElement('div');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  document.body.append(container);
  root = createRoot(container);

  const chat = createElement(
    ChangesContext,
    { value: { threadId: 'thread-1', tell } },
    createElement(I18nextProvider, { i18n }, element),
  );

  await act(async () => root?.render(createElement(QueryClientProvider, { client }, chat)));

  const press = async (name: string) => {
    const button = () =>
      [...container.querySelectorAll('button')].find((each) => each.textContent === name);

    await vi.waitFor(() => expect(button()?.disabled).toBe(false));
    await act(async () => button()?.click());
  };

  const reads = (text: string) => vi.waitFor(() => expect(container.textContent).toContain(text));

  return { container, press, reads };
};

const approval = async () => {
  const { ApprovalRow } = await import('../changes/ApprovalRow');

  return show(createElement(ApprovalRow, { changeId: 'one' }));
};

it('stands for a call that waits for the member, and for no other', () => {
  const waits = { ok: false, code: 'WAITING_FOR_APPROVAL', changeId: 'one' };

  expect(cardRowOf('callApi', 'call', waits)).toEqual(ROWS[0]);
  expect(cardRowOf('callApi', 'call', { ok: false, code: 'NOT_ALLOWED' })).toBeNull();
});

it('shows what a change does, runs it on Approve and tells the agent', async () => {
  const { container, press, reads } = await approval();

  await reads('Delete one');
  expect(container.textContent).toContain('Tag of one');
  expect(container.textContent).toContain('You can’t undo this');

  await press('Approve');
  await reads('Approved: Delete one');
  expect(decided).toEqual(['approve']);
  expect(tell).toHaveBeenCalledWith('Approved: Delete one');
  expect(container.querySelector('button')).toBeNull();
});

it('says why an approved change was not done', async () => {
  const { press, reads } = await approval();

  await press('Always allow');
  await reads(FAILS);
  expect(decided).toEqual(['always']);
});

it('drops a change on Decline', async () => {
  const { press, reads } = await approval();

  await press('Decline');
  await reads('Declined: Delete one');
  expect(tell).toHaveBeenCalledWith('Declined: Delete one');
});

const at = (time: string) => Date.parse(`2026-12-01T${time}:00.000Z`);

it('undoes what one reply changed, and names each kind once', async () => {
  const { UndoRow } = await import('../changes/UndoRow');

  const made: Partial<AssistantChange> = {
    status: 'done',
    canUndo: true,
    title: null,
    summary: 'Create a customer',
  };

  changes = [
    change('later', { ...made, summary: 'Create a tag', createdAt: '2026-12-01T11:00:00.000Z' }),
    change('two', made),
    change('one', made),
  ];

  const { container, press, reads } = await show(
    createElement(UndoRow, { rows: ROWS, startedAt: at('09:59'), endedAt: at('10:01') }),
  );

  await reads('Changed: Create a customer ×2');
  expect(container.textContent).not.toContain('Create a tag');

  await press('Undo');
  await reads('Undone');
  expect(container.querySelector('button')).toBeNull();
});

it('takes back what may run without asking', async () => {
  const { AllowedChanges } = await import('../changes/AllowedChanges');

  allowed = [
    {
      id: 'a',
      action: 'tags.remove',
      label: 'Delete a tag',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  const { container, press, reads } = await show(
    createElement(AllowedChanges, { agentId: undefined }),
  );

  await reads('Delete a tag');
  await press('Ask again');
  await vi.waitFor(() => expect(container.textContent).toBe(''));
});
