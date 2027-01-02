import { act } from 'react';
import { vi } from 'vite-plus/test';
import { setUpSettings } from './settingsHarness';

export const AT = '2026-12-20T08:00:00.000Z';

/** An AI employee as core sends it to its own page. */
export const EMPLOYEE = {
  id: 'agent-1',
  name: 'Desk',
  template: null,
  instructions: 'Checks unpaid invoices each morning.',
  provider: null,
  model: null,
  keyId: null,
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
  key: null,
};

/** How core ends a list that has no more pages. */
export const LAST_PAGE = {
  hasNextPage: false,
  hasPreviousPage: false,
  startCursor: null,
  endCursor: null,
};

/** A team DM at the start of its history. */
const direct = {
  id: 'dm',
  kind: 'direct',
  memberCount: 2,
  membership: { role: 'member' },
  bridges: [],
  people: [{ id: EMPLOYEE.userId, name: EMPLOYEE.name, kind: 'agent' }],
  canPost: true,
};

export const directReplies = {
  '/core/v1/users': () => ({ data: [] }),
  '/core/v1/chat/direct': () => direct,
  '/core/v1/chat/settings': () => ({ agentIds: null, retentionDays: null }),
  '/core/v1/chat/channels/dm': () => direct,
  '/core/v1/chat/channels/dm/messages': () => ({
    data: [],
    pageInfo: LAST_PAGE,
  }),
};

const SARAA = { id: 'user-1', name: 'Saraa Bold', email: 'saraa@acme.mn', avatarUrl: null };

const OLIVIA = { id: 'user-2', name: 'Olivia Owner', email: 'olivia@acme.mn', avatarUrl: null };

/** The chats with the employee, which Olivia started and both wrote in. */
const PEOPLE = [
  { ...OLIVIA, messageCount: 2, lastMessageAt: AT },
  { ...SARAA, messageCount: 1, lastMessageAt: AT },
];

export const threadOf = (id: string, actsAs: string | null, updatedAt = AT) => ({
  id,
  userId: actsAs ? OLIVIA.id : SARAA.id,
  participants: actsAs ? PEOPLE : [],
  title: 'Unpaid invoices',
  actsAs,
  plugin: null,
  agentKey: null,
  instance: null,
  pinned: false,
  createdAt: AT,
  updatedAt,
});

const wrote = (id: number, text: string, sender?: typeof SARAA) => ({
  id,
  conversationId: 0,
  kind: 'assistant.user',
  data: [...(sender ? [{ type: 'data-sender', data: sender }] : []), { type: 'text', text }],
});

const answered = (id: number, text: string) => ({
  id,
  conversationId: 0,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content: [{ type: 'text', text }] }],
});

/** Two people ask and the employee answers; the first message is from before chats were shared. */
export const WATCHED = {
  value: {
    conversation: { id: 0 },
    entries: [
      wrote(1, 'Go'),
      answered(2, 'Three are unpaid'),
      wrote(3, 'Which ones?', SARAA),
      answered(4, 'Numbers 4, 8 and 15'),
    ],
    docs: {},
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

/** Answers core's calls with `answer` and loads the employee's page with what it opens lazily, so
 * a test waits for the page alone. */
export const setUpEmployeePage = async (answer: (request: Request) => Promise<Response>) => {
  await setUpSettings();
  vi.stubGlobal('fetch', answer);

  const { i18n } = await import('~/i18n');

  await Promise.all([
    import('../agents/AgentPage'),
    import('../agents/EmployeeDirect'),
    import('~/modules/chat/EmployeeMessages'),
    i18n.loadNamespaces(['assistant', 'chat']),
  ]);
};
