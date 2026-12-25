import type { ChatCall } from '@erxes/core-contract';
import type { Page } from '@playwright/test';
import { expect, expectAccessible, test, unique } from './fixtures';

/**
 * Answers for the calls API, as tests have no LiveKit server. The key is made up, so the window
 * opens and never connects.
 */
const pretendCalls = async (page: Page, first: ChatCall[]) => {
  let live = first;
  const sent: string[] = [];

  await page.route('**/core/v1/chat/calls**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const step = pathname.split('/').at(-1) ?? '';

    if (request.method() === 'GET') return route.fulfill({ json: { enabled: true, data: live } });

    if (step !== 'seen') sent.push(step);

    if (step === 'decline' || step === 'leave') live = [];

    if (step === 'join')
      return route.fulfill({
        json: { call: live[0], url: 'https://calls.invalid', token: 'made-up' },
      });

    return route.fulfill({ json: { ok: true } });
  });

  return sent;
};

const conversation = async (
  { chat, users, auth }: Parameters<Parameters<typeof test>[2]>[0]['api'],
  kind: ChatCall['kind'],
) => {
  const name = `Nomin ${unique()}`;
  const { user } = await auth.me();

  const { id } = await users.invite({
    email: `caller-${unique()}@e2e.test`,
    password: `Cc-${unique()}${unique()}-1`,
    fullName: name,
    role: 'member',
  });

  const channel = await chat.openDirect({ userIds: [id] });
  const person = { email: null, avatarUrl: null, kind: 'member' as const };

  const call: ChatCall = {
    id: `call${unique()}`,
    channelId: channel.id,
    kind,
    startedBy: id,
    answeredAt: null,
    createdAt: new Date().toISOString(),
    channelName: null,
    people: [
      { ...person, id, name, state: 'joined' },
      { ...person, id: user.id, name: user.fullName, state: 'ringing' },
    ],
  };

  return { name, channel, call };
};

test('a call rings over any page, and declining stops it', async ({ page, api }) => {
  const { name, call } = await conversation(api, 'voice');
  const sent = await pretendCalls(page, [call]);

  await page.goto('/');
  const ringing = page.getByRole('region', { name: `${name} is calling` });

  await expect(ringing.getByText('Voice call')).toBeVisible();
  await expectAccessible(page);
  await ringing.getByRole('button', { name: 'Decline' }).click();
  await expect(ringing).toBeHidden();
  expect(sent).toEqual(['decline']);
});

test('a member answers a video call and hangs up', async ({ page, api }) => {
  const { name, call } = await conversation(api, 'video');
  const sent = await pretendCalls(page, [call]);

  await page.goto('/');
  await page
    .getByRole('region', { name: `${name} is calling` })
    .getByRole('button', { name: 'Answer' })
    .click();

  const window = page.getByRole('region', { name: `Call with ${name}` });

  await expect(window.getByRole('button', { name: 'Leave the call' })).toBeVisible();
  await expectAccessible(page);
  await window.getByRole('button', { name: 'Shrink the call' }).click();
  await expect(window.getByRole('button', { name: 'Enlarge the call' })).toBeVisible();
  await expectAccessible(page);
  await window.getByRole('button', { name: 'Leave the call' }).click();
  await expect(window).toBeHidden();
  expect(sent).toEqual(['join', 'leave']);
});

test('a direct chat offers voice and video calls', async ({ page, api }) => {
  const { channel } = await conversation(api, 'voice');

  await pretendCalls(page, []);
  await page.goto(`/chat/${channel.id}`);
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await expect(dock.getByRole('button', { name: 'Voice call' })).toBeVisible();
  await expect(dock.getByRole('button', { name: 'Video call' })).toBeVisible();
  await expectAccessible(page);
});
