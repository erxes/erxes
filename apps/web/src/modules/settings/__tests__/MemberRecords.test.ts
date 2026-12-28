// @vitest-environment happy-dom
import type * as ErxesUi from 'erxes-ui';
import { act, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { mount, unmount } from './settingsHarness';

const { member, pluginJson } = vi.hoisted(() => ({
  member: { permissions: ['hr.employee.manage'] },
  pluginJson: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('~/modules/auth/session', () => ({
  useCan: () => (action: string) => member.permissions.includes(action),
}));

vi.mock('erxes-ui', async (importOriginal) => ({
  ...(await importOriginal<typeof ErxesUi>()),
  pluginJson,
}));

const HR = {
  name: 'hr',
  manifest: {
    title: 'HR',
    version: '1',
    memberRecords: { label: 'People', permission: 'hr.employee.manage' },
  },
  installation: { status: 'active' },
};

let installed: unknown[] = [];

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url);

    if (pathname === '/core/v1/plugins') return Response.json({ data: installed });

    return pathname === '/core/v1/users' && request.method === 'POST'
      ? Response.json({ id: 'user-ana' }, { status: 201 })
      : Response.json({ code: 'NOT_FOUND' }, { status: 404 });
  });
  await import('~/modules/onboarding/components/InviteCard');
}, 30_000);

beforeEach(() => {
  installed = [HR];
  member.permissions = ['hr.employee.manage'];
  pluginJson.mockReset().mockResolvedValue({ added: ['user-ana'], failed: [] });
});

afterEach(unmount);

const LABEL = 'Also add to People';

const invitation = async (text = LABEL) => {
  const { InviteCard } = await import('~/modules/onboarding/components/InviteCard');

  return mount('/', text, createElement(InviteCard));
};

/** The invitation once core has said which plugins are installed. */
const withoutSwitch = async () => {
  const container = await invitation('Send');

  await act(async () => new Promise((resolve) => setTimeout(resolve, 100)));

  return switchIn(container);
};

const switchIn = (container: Element) => container.querySelector<HTMLElement>('[role="switch"]');

/** Types an email and sends the invitation. */
const invite = async (container: Element) => {
  const input = container.querySelector('input[inputmode="email"]');

  if (!(input instanceof HTMLInputElement)) throw new Error('no email field');

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
      input,
      'ana@acme.mn ',
    );
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await vi.waitFor(() => expect(container.querySelectorAll('li')).toHaveLength(1));
  await act(async () => [...container.querySelectorAll('button')].at(-1)?.click());
  await vi.waitFor(() => expect(container.querySelectorAll('li')).toHaveLength(0));
};

describe('"Also add to" on an invitation', { timeout: 20_000 }, () => {
  it('is on, and adds the new member to the plugin', async () => {
    const container = await invitation();

    expect(switchIn(container)?.getAttribute('aria-checked')).toBe('true');
    await invite(container);
    expect(pluginJson).toHaveBeenCalledWith('hr', '/memberRecords', expect.anything(), {
      method: 'POST',
      json: { userIds: ['user-ana'] },
    });
  });

  it('keeps an outsider out once switched off', async () => {
    const container = await invitation();

    await act(async () => switchIn(container)?.click());
    expect(switchIn(container)?.getAttribute('aria-checked')).toBe('false');
    await invite(container);
    expect(pluginJson).not.toHaveBeenCalled();
  });

  it('isn’t there without the plugin, or for a member who may not add to it', async () => {
    installed = [];
    expect(await withoutSwitch()).toBeNull();
    unmount();

    installed = [HR];
    member.permissions = [];
    expect(await withoutSwitch()).toBeNull();
  });
});
