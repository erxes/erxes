import { AT, EMPLOYEE } from '~/modules/settings/__tests__/employee';

/** The employee's own thread of the direct chat. */
export const THREAD = 'thread-1';

export const messageOf = (
  id: string,
  userId: string,
  body: string,
  answerId: string | null = null,
) => ({
  id,
  channelId: 'dm',
  threadId: null,
  userId,
  kind: 'message',
  source: 'erxes',
  body,
  answerId,
  mentions: [],
  fileIds: [],
  artifacts: [],
  sections: [],
  reactions: [],
  repliers: [],
  replyCount: 0,
  person: { id: userId, name: userId === EMPLOYEE.userId ? EMPLOYEE.name : 'Bat' },
  createdAt: AT,
});

/** The direct chat, latest first: a job, its answer, and another question. */
export const MESSAGES = [
  messageOf('ask-2', 'u1', 'List the deals'),
  messageOf('answer-1', EMPLOYEE.userId, 'Noted.', `${THREAD}:4`),
  messageOf('ask-1', 'u1', 'We quote in MNT'),
];

const asked = (id: number, messageId: string) => ({
  id,
  kind: 'assistant.user',
  data: [
    { type: 'text', text: messageId },
    { type: 'data-chat', data: { messageId } },
  ],
});

const said = (id: number, ...content: Record<string, unknown>[]) => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content, stopReason: 'stop' }],
});

const call = (id: string, name: string, args: Record<string, unknown>) => ({
  type: 'toolCall',
  id,
  name,
  arguments: args,
});

const result = (id: number, toolCallId: string, value: unknown) => ({
  id,
  kind: 'pi.toolResult',
  model: [
    {
      role: 'toolResult',
      toolCallId,
      toolName: 'tool',
      content: [{ type: 'text', text: JSON.stringify(value) }],
      isError: false,
    },
  ],
});

const LEARNED = {
  ok: true,
  id: 'memory-1',
  key: 'currency',
  content: 'Prices in MNT',
  before: null,
};

/** What the thread holds of the first answer. */
export const ANSWERED = [
  asked(1, 'ask-1'),
  said(2, call('c1', 'remember', { key: 'currency', content: 'Prices in MNT' })),
  result(3, 'c1', LEARNED),
  said(4, { type: 'text', text: 'Noted.' }),
];

/** The same, and it looked something up for its answer. */
export const WORKED = [
  asked(0, 'ask-1'),
  said(
    1,
    call('c0', 'callApi', { procedure: 'customers.list' }),
    call('c1', 'remember', { key: 'currency', content: 'Prices in MNT' }),
  ),
  result(2, 'c0', { ok: true }),
  result(3, 'c1', LEARNED),
  said(4, { type: 'text', text: 'Noted.' }),
];

/** And of the question after it, which the member stopped. */
export const STOPPED = [asked(5, 'ask-2'), said(6, call('c2', 'searchApi', { query: 'deals' }))];

/** A part of a page a message points to. */
export const SECTION = {
  id: 's1',
  title: 'Open deals',
  path: '/sales/deals',
  text: 'Solongo LLC, 4 200 000',
  snapshot: 'page-1',
  width: 400,
  height: 200,
  locator: { steps: [0], label: 'Open deals' },
};
