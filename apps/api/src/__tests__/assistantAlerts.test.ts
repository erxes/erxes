import { assistantDevices, runAs, secrets, system, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { assistantPushJob } from '~/modules/notifications/assistantPush';
import { notify } from '~/modules/notifications/notifications.service';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import * as firebase from '~/modules/notifications/firebase';
import { chat, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';

const key = 'fake-kimi-key-for-alerts-0001';
const kind = 'core.assistant.reply';
const token = 'test-assistant-device-token';

const drain = async () => {
  await makeDue();
  await settle();
};

describe('Assistant alerts', () => {
  useTestDatabase();
  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  const send = vi.spyOn(firebase, 'sendAssistantPush').mockResolvedValue('sent');
  const credentials = config.assistantFirebaseCredentials;
  beforeAll(async () => {
    config.assistantFirebaseCredentials = 'test';
    model = await fakeModel(key);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), key);
  });
  afterAll(async () => {
    config.assistantFirebaseCredentials = credentials;
    send.mockRestore();
    await model.close();
  });

  const reply = async () => {
    model.script(() => ({ text: 'Private reply' }));

    const { threadId, view } = await chat(t.owner(), {
      message: userMessage('A private question'),
      model: 'kimi-k3',
    });

    const answer = view.entries.findLast((entry) =>
      entry.model?.some((message) => message.role === 'assistant'),
    )?.id;

    if (!answer) throw new Error('Missing reply');

    await vi.waitFor(async () => {
      const queued = await adminDb().execute(
        sql`select id from core_queue.job where name='assistant.reply' and data->'payload'->>'threadId'=${threadId}`,
      );

      expect(queued.rows).toHaveLength(1);
    });

    return { id: threadId, answer };
  };

  it('only registers signed-in members, removes one phone and isolates workspaces', async () => {
    const register = { token, enabled: true };
    await expect(t.hr().notifications.assistantDevice(register)).rejects.toMatchObject({
      status: 403,
    });
    await t.owner().notifications.assistantDevice(register);
    await t.owner().notifications.assistantDevice(register);
    await t.member().notifications.assistantDevice({ ...register, enabled: false });
    const other = t.client(await t.token(t.ids.otherOwner, t.ids.otherOrg));
    await other.notifications.assistantDevice(register);
    expect(await adminDb().select().from(assistantDevices)).toHaveLength(2);
    await other.notifications.assistantDevice({ ...register, enabled: false });
    expect(await adminDb().select().from(assistantDevices)).toHaveLength(1);
  });

  it('retires only the signed-out session and its vaulted token', async () => {
    const phone = t.browser('erxes_session=' + (await t.token())).api;
    const second = token + '-logout';
    await phone.notifications.assistantDevice({ token, enabled: true });
    await t.owner().notifications.assistantDevice({ token, enabled: true });
    // A delayed unlink from the previous login must leave the new registration intact.
    await phone.notifications.assistantDevice({ token, enabled: false });
    await phone.notifications.assistantDevice({ token: second, enabled: true });
    const rows = await adminDb().select().from(assistantDevices);
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(token);
    await phone.auth.signOut({});
    const remaining = await adminDb().select().from(assistantDevices);
    expect(remaining).toHaveLength(1);
    const removed = rows.find((row) => row.id !== remaining[0]?.id);

    if (!removed) throw new Error('Expected the signed-out registration to be removed');
    expect(
      await adminDb().select().from(secrets).where(eq(secrets.id, removed.tokenSecretId)),
    ).toEqual([]);
  });

  it('keeps an inbox update when the optional phone queue fails inside Postgres', async () => {
    await t.owner().notifications.assistantDevice({ token, enabled: true });

    const enqueue = vi.spyOn(assistantPushJob, 'enqueueAll').mockImplementationOnce(async (tx) => {
      await tx.execute(sql`select 1/0`);

      return [];
    });

    try {
      await withOrg(t.ids.org, (tx) =>
        runAs(system('test failed phone queue'), () =>
          notify(tx, {
            userIds: [t.ids.owner],
            kind: 'core.assistant.limit',
            title: 'Limit reached',
          }),
        ),
      );
      expect(enqueue).toHaveBeenCalledOnce();
      expect(
        (await t.owner().notifications.list({ kind: 'core.assistant.limit' })).data[0]?.title,
      ).toBe('Limit reached');
    } finally {
      enqueue.mockRestore();
    }
  });

  it('alerts on an unseen answer once, then clears the badge on viewing', async () => {
    await t.owner().notifications.assistantDevice({ token, enabled: true });
    const result = await reply();
    await t.member().assistant.seenReply(result);
    await drain();
    expect(send).toHaveBeenCalledTimes(1);
    const inbox = await t.owner().notifications.list({ kind, unread: 'true' });
    expect(inbox.data).toMatchObject([
      { link: '/assistant?thread=' + result.id, data: { answer: result.answer } },
    ]);
    expect(send).toHaveBeenCalledWith(token, inbox.data[0]?.id, 'Your Assistant reply is ready.');
    await t.owner().assistant.seenReply(result);
    expect((await t.owner().notifications.list({ kind, unread: 'true' })).data).toEqual([]);
    await t.owner().notifications.markRead({ ids: inbox.data.map((item) => item.id), read: false });
    expect((await t.owner().notifications.list({ kind, unread: 'true' })).data).toHaveLength(1);
    await t.owner().assistant.seenReply(result);
    expect((await t.owner().notifications.list({ kind, unread: 'true' })).data).toEqual([]);
  });

  it('stays quiet for a visible reply and respects muted replies', async () => {
    await t.owner().notifications.assistantDevice({ token, enabled: true });
    const before = await t.owner().notifications.list({ kind });
    await t.owner().assistant.seenReply(await reply());
    await drain();
    await t.owner().notifications.updateSettings({ groups: { replies: 'off' } });
    await reply();
    await drain();
    expect((await t.owner().notifications.list({ kind })).data).toEqual(before.data);
    expect(send).not.toHaveBeenCalled();
    await t.owner().notifications.updateSettings({ groups: { replies: 'inbox' } });
  });

  it('sends only AI updates to the intended phones and removes an unregistered device', async () => {
    const second = token + '-second';
    await t.owner().notifications.assistantDevice({ token, enabled: true });
    await t.owner().notifications.assistantDevice({ token: second, enabled: true });

    const alert = (kinds: string[]) =>
      withOrg(t.ids.org, (tx) =>
        runAs(system('test AI alerts'), () =>
          notify(
            tx,
            kinds.map((event) => ({
              userIds: [t.ids.owner],
              kind: event,
              title: 'Private details',
            })),
          ),
        ),
      );

    await alert([
      'core.assistant.work',
      'core.assistant.limit',
      'core.assistant.escalation',
      'core.customer.assigned',
    ]);
    const member = t.client(await t.token(t.ids.member));
    await member.notifications.assistantDevice({ token: second, enabled: true });
    await drain();
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls.map(([phone, , body]) => [phone, body])).toEqual(
      expect.arrayContaining([
        [token, 'An AI employee has an update for you.'],
        [token, 'An AI employee reached its monthly token limit.'],
        [token, 'There’s news about a request for help.'],
      ]),
    );
    send.mockResolvedValueOnce('expired');
    await alert(['core.assistant.work']);
    await drain();
    expect(send).toHaveBeenCalledTimes(4);
    expect(
      await adminDb().select({ userId: assistantDevices.userId }).from(assistantDevices),
    ).toEqual([{ userId: t.ids.member }]);
    await member.notifications.assistantDevice({ token: second, enabled: false });
  });
});
