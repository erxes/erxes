import { agents } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { adminDb, useTestDatabase } from './db';
import { fakeModel } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-agent-providers-01';

const PICK = { provider: 'kimi', model: 'kimi-k3' } as const;

const connect = (api: CoreClient) =>
  api.integrations.connect({ key: 'kimi', name: 'Kimi', keys: { apiKey: KEY } });

const offered = async (api: CoreClient) =>
  (await api.assistant.models()).data.map(({ provider }) => provider);

describe('the AI providers an AI employee can run on', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let desk: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    model.models(['kimi-k3']);
    desk = await teamAgent(t.owner(), 'Desk');
  });

  afterAll(() => model.close());

  it('requires an organisation AI provider connection and refuses members without assistant.manage', async () => {
    expect(await offered(t.owner())).toEqual([]);

    await expect(connect(t.member())).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
    await expect(t.owner().agents.update({ id: desk.id, ...PICK })).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(
      t.owner().agents.create({ name: 'Second', instructions: 'Help.', ...PICK }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('says one put on it before runs on nothing, the same to everyone', async () => {
    await adminDb().update(agents).set(PICK).where(eq(agents.id, desk.id));

    expect((await t.owner().agents.get({ id: desk.id })).runsOn).toBeNull();
    expect((await t.member().agents.get({ id: desk.id })).runsOn).toBeNull();
    await expect(t.owner().agents.try({ id: desk.id, text: 'Hi' })).rejects.toMatchObject({
      status: 400,
      code: 'ASSISTANT_NO_CONNECTION',
    });
  });

  it('runs on the organisation’s connection, which every member reads', async () => {
    await connect(t.owner());

    expect(await offered(t.member())).toEqual(['kimi']);
    expect(await offered(t.other())).toEqual([]);

    await t.owner().agents.update({ id: desk.id, ...PICK });

    expect((await t.member().agents.get({ id: desk.id })).runsOn).toEqual(PICK);

    model.script(() => ({ text: 'Three are unpaid.' }));

    const direct = await t.owner().chat.openDirect({ userIds: [desk.userId] });

    await t.owner().chatMessages.send({ channelId: direct.id, body: 'Which are unpaid?' });
    await settle();

    const { data } = await t.owner().chatMessages.list({ channelId: direct.id });

    expect(data[0]).toMatchObject({ userId: desk.userId, body: 'Three are unpaid.' });
  });

  it('refuses a member who does not manage AI settings', async () => {
    await expect(t.member().agents.update({ id: desk.id, ...PICK })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
  });
});
