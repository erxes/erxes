import { act } from 'react';

export const AT = '2026-12-20T08:00:00.000Z';

/** An AI employee as core sends it to its own page. */
export const EMPLOYEE = {
  id: 'agent-1',
  name: 'Desk',
  template: null,
  instructions: 'Checks unpaid invoices each morning.',
  provider: null,
  model: null,
  keyId: 'key-1',
  portalId: null,
  web: false,
  memory: true,
  userId: 'user-9',
  createdBy: 'user-1',
  createdAt: AT,
  updatedAt: AT,
  inTeam: true,
  monthlyTokenLimit: null,
  avatarBody: 'squircle',
  avatarColor: 'blue',
  avatarExpression: 'attentive',
  usedThisMonth: 0,
  runsOn: { provider: 'openai', model: 'gpt-a' },
  plugins: [],
  key: {
    id: 'key-1',
    userId: 'user-1',
    name: 'Desk',
    kind: 'regular',
    areas: { contacts: 'read' },
    pluginAccess: {},
    actions: {},
    integrations: [],
    mcpServers: [],
    ownRecords: false,
    unitIds: [],
    tagIds: [],
    allowedIps: [],
    redirectUris: [],
    updatedAt: AT,
  },
};

/** An automation as core lists it: a daily workflow of `EMPLOYEE`, unless `over` says else. */
export const automationOf = (over: Record<string, unknown> = {}) => ({
  id: 'flow-1',
  name: 'Morning brief',
  description: null,
  kind: 'ai',
  status: 'active',
  definition: {
    trigger: { kind: 'schedule', every: 'day', at: '09:00' },
    steps: [{ id: 'ai', type: 'ai', agentId: EMPLOYEE.userId, goal: '' }],
    reentry: 'always',
  },
  nextRunAt: AT,
  activeVersion: 1,
  activatedBy: 'user-1',
  createdAt: AT,
  updatedAt: AT,
  stats: { running: 0, succeeded: 4, failed: 1 },
  hookUrl: 'http://core.test/hook',
  hookSample: null,
  ...over,
});

/** The button a member sees by this name. */
export const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (each) => each.getAttribute('aria-label') === name || each.textContent === name,
  );

export const press = (name: string) => act(async () => button(name)?.click());

/** Types into a field the way React hears it. */
export const fill = (field: HTMLInputElement | HTMLTextAreaElement | null, text: string) =>
  act(async () => {
    if (!field) throw new Error('No such field');

    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set?.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
