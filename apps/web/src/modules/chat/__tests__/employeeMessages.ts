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
