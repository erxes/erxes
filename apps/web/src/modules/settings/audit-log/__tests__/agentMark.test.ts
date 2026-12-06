// @vitest-environment happy-dom
import type { Activity, AuditEntry } from '@erxes/core-contract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

const AGENT = { agentKeyId: 'key00000000000001', agentKeyName: 'Item helper' };

const entry: AuditEntry = {
  id: 'entry1',
  actorType: 'user',
  actorId: 'saraa0000000000001',
  action: 'product.created',
  targetType: 'product',
  targetId: 'product000000001',
  targetLabel: 'Desk lamp',
  changes: null,
  metadata: { agent: { keyId: AGENT.agentKeyId } },
  ip: null,
  userAgent: null,
  source: 'core',
  createdAt: '2026-12-02T00:00:00.000Z',
  ...AGENT,
};

const activity: Activity = {
  id: 'a1',
  targetType: 'customer',
  targetId: 'c1',
  source: 'core',
  type: 'customer.updated',
  summary: null,
  data: { changes: { lastName: [null, 'Bold'] } },
  link: null,
  entityType: null,
  entityId: null,
  actorType: 'user',
  actorId: 'saraa0000000000001',
  occurredAt: '2026-12-02T00:00:00.000Z',
  actorName: 'Saraa Bat',
  actorAvatarUrl: null,
  actorKind: 'member',
  note: null,
  reactions: {},
  ...AGENT,
};

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', async () => Response.json({ data: [] }));

  const { i18nReady } = await import('~/i18n');

  await i18nReady;
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const render = async (children: ReactNode) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(BrowserRouter, null, createElement(NuqsAdapter, null, children)),
      ),
    );
  });

  return container;
};

const badges = (container: HTMLElement) => {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const found: string[] = [];

  while (walker.nextNode()) {
    if (walker.currentNode.textContent === 'AI employee') found.push('AI employee');
  }

  return found;
};

describe('a change an agent made for a member', () => {
  it('shows AI employee on its audit row, and names the key in Details, not as JSON', async () => {
    const { AuditTable } = await import('../AuditEntries');

    const paging = {
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: () => undefined,
    };

    const container = await render(createElement(AuditTable, { entries: [entry], paging }));

    expect(badges(container)).toEqual(['AI employee']);

    const details = container.querySelector<HTMLButtonElement>('button[aria-label="Details"]');

    await act(async () => details?.click());

    expect(container.textContent).toContain('AI employee key Item helper');
    expect(container.textContent).not.toContain('"agent"');
  });

  it('shows AI employee on its timeline entry', async () => {
    const { ActivityItem } = await import('~/modules/activity/ActivityItem');

    const container = await render(
      createElement(
        'ul',
        null,
        createElement(ActivityItem, {
          activity,
          lookups: { members: new Map(), tags: new Map(), fields: new Map() },
          last: true,
          pageTarget: { type: 'customer', id: 'c1' },
        }),
      ),
    );

    expect(badges(container)).toEqual(['AI employee']);
  });
});
