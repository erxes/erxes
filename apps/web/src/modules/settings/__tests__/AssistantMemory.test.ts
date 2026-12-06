// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { Outlet } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { renderSettingsRoutes, setUpSettings, unmount } from './settingsHarness';

vi.mock('~/modules/auth/session', () => ({
  useCan: () => () => true,
  useSession: () => ({ organization: { country: 'MN', currency: 'MNT' }, user: {} }),
}));

vi.mock('~/modules/app/MainLayout', () => ({ MainLayout: () => createElement(Outlet) }));

const AT = '2026-12-06T08:00:00.000Z';

interface Row {
  id: string;
  key: string;
  content: string;
  source: 'agent' | 'member';
  customerId: null;
  customerName: null;
  createdAt: string;
  updatedAt: string;
}

const state = {
  enabled: true,
  rows: [] as Row[],
  sent: [] as unknown[],
  skillsSent: [] as unknown[],
};

const contentOf = (body: unknown) =>
  typeof body === 'object' && body !== null && 'content' in body && typeof body.content === 'string'
    ? body.content
    : '';

const answer = async (request: Request) => {
  const { pathname } = new URL(request.url);

  if (pathname === '/core/v1/assistant/memories' && request.method === 'GET') {
    return Response.json({ enabled: state.enabled, data: state.rows });
  }

  if (pathname === '/core/v1/assistant/memories' && request.method === 'PUT') {
    const body: unknown = await request.json();

    const row: Row = {
      id: `m${state.rows.length + 1}`,
      key: 'reply-in-mongolian',
      content: contentOf(body),
      source: 'member',
      customerId: null,
      customerName: null,
      createdAt: AT,
      updatedAt: AT,
    };

    state.sent.push(body);
    state.rows = [row];

    return Response.json(row);
  }

  if (pathname === '/core/v1/assistant/memories/settings') {
    state.enabled = false;

    return Response.json({ enabled: false });
  }

  if (pathname === '/core/v1/plugins') return Response.json({ data: [] });

  if (pathname === '/core/v1/assistant/skills' && request.method === 'PUT') {
    const body: unknown = await request.json();

    state.skillsSent.push(body);

    return Response.json({
      id: 's1',
      name: 'weekly-sales-summary',
      description: 'Sum the week',
      instructions: '1. Pull invoices',
      author: 'member',
      ownerKind: 'member',
      ownerId: 'u1',
      createdAt: AT,
      updatedAt: AT,
    });
  }

  if (pathname === '/core/v1/assistant/skills') {
    return Response.json({
      personal: [
        {
          id: 's0',
          name: 'weekly--sales',
          description: 'Sum the week',
          instructions: '1. Pull invoices',
          author: 'member',
          ownerKind: 'member',
          ownerId: 'u1',
          createdAt: AT,
          updatedAt: AT,
        },
      ],
      org: [],
      builtIn: [{ name: 'create-report', description: 'Build an HTML report' }],
      plugin: [],
      canManageOrg: true,
    });
  }

  throw new Error('offline');
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);
});

afterEach(unmount);

const button = (container: Element, text: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => candidate.textContent === text,
  );

describe('my assistant memory', () => {
  it('starts from an example, lists it as manual, and shows the off strip when turned off', async () => {
    const container = await renderSettingsRoutes(
      '/settings/assistant-memory',
      'Nothing remembered yet',
    );

    await act(async () => button(container, 'Reply in Mongolian')?.click());

    expect(state.sent).toEqual([{ content: 'Reply in Mongolian' }]);
    await vi.waitFor(() => expect(container.textContent).toContain('reply-in-mongolian'));
    expect(container.textContent).toContain('Manual');
    expect(button(container, 'Clear all')).toBeDefined();

    const toggle = container.querySelector<HTMLElement>('[role="switch"]');

    await act(async () => toggle?.click());
    await vi.waitFor(() => expect(container.textContent).toContain('Memory is off'));
    expect(container.textContent).toContain('Reply in Mongolian');
  });
});

const fill = async (field: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
  expect(field).not.toBeNull();

  await act(async () => {
    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;

    Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(field, value);
    field?.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

const newSkillDialog = async () => {
  const container = await renderSettingsRoutes('/settings/assistant-memory', 'Skills');

  const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (candidate) => candidate.textContent === 'Skills',
  );

  await act(async () => tab?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await vi.waitFor(() => expect(container.textContent).toContain('Workspace skills'));
  expect(container.textContent).not.toContain('create-report');

  await act(async () => button(container, 'New skill')?.click());

  return vi.waitFor(() => {
    const found = document.body.querySelector<HTMLElement>('[role="dialog"]');

    expect(found).not.toBeNull();

    return found;
  });
};

describe('my assistant skills', () => {
  it('hides built-in skills and saves a skill named from a plain title', async () => {
    const dialog = await newSkillDialog();

    const [name, when] = dialog?.querySelectorAll('input') ?? [];

    await fill(name ?? null, 'Weekly Sales Summary');
    await fill(when ?? null, 'Sum the week');
    await fill(dialog?.querySelector('textarea') ?? null, '1. Pull invoices');

    expect(dialog?.textContent).toContain('weekly-sales-summary');

    await act(async () => (dialog ? button(dialog, 'Save') : undefined)?.click());
    await vi.waitFor(() =>
      expect(state.skillsSent).toEqual([
        {
          name: 'weekly-sales-summary',
          description: 'Sum the week',
          instructions: '1. Pull invoices',
          scope: 'member',
        },
      ]),
    );
  });

  it('names a skill titled in Mongolian Cyrillic with Latin letters', async () => {
    const dialog = await newSkillDialog();
    const [name] = dialog?.querySelectorAll('input') ?? [];

    await fill(name ?? null, 'Долоо хоногийн тайлан');

    expect(dialog?.textContent).toContain('doloo-khonogiin-tailan');
  });

  it('asks for letters or numbers when a title has none, and keeps Save off', async () => {
    const dialog = await newSkillDialog();
    const [name, when] = dialog?.querySelectorAll('input') ?? [];

    await fill(name ?? null, '!!! ???');
    await fill(when ?? null, 'Sum the week');
    await fill(dialog?.querySelector('textarea') ?? null, '1. Pull invoices');

    expect(dialog?.textContent).toContain('Use letters or numbers');
    expect(dialog ? button(dialog, 'Save')?.hasAttribute('disabled') : false).toBe(true);

    await fill(name ?? null, 'Weekly');

    expect(dialog?.textContent).not.toContain('Use letters or numbers');
  });

  it('keeps an existing skill name that is already valid when saving an edit', async () => {
    state.skillsSent = [];

    const container = await renderSettingsRoutes('/settings/assistant-memory', 'Skills');

    const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      (candidate) => candidate.textContent === 'Skills',
    );

    await act(async () => tab?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    const edit = await vi.waitFor(() => {
      const found = container.querySelector<HTMLButtonElement>('button[aria-label="Edit"]');

      expect(found).not.toBeNull();

      return found;
    });

    await act(async () => edit?.click());

    const dialog = await vi.waitFor(() => {
      const found = document.body.querySelector<HTMLElement>('[role="dialog"]');

      expect(found).not.toBeNull();

      return found;
    });

    await act(async () => (dialog ? button(dialog, 'Save') : undefined)?.click());
    await vi.waitFor(() =>
      expect(state.skillsSent).toEqual([
        expect.objectContaining({ skillId: 's0', name: 'weekly--sales' }),
      ]),
    );
  });
});
