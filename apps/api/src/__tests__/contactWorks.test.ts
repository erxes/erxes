import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, userTextOf } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0046';

describe('an AI employee on a customer or company', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let agent: Awaited<ReturnType<typeof teamAgent>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    agent = await teamAgent(t.owner(), 'Researcher');
  });

  afterAll(() => model.close());

  const finish = { tool: 'finishWork', input: { outcome: 'done', summary: 'Two sites found.' } };

  it('does what a member asks of it there, and nothing else until that ends', async () => {
    const { id: recordId } = await t.owner().companies.create({ primaryName: 'Nomin' });
    const record = { recordType: 'company', recordId };
    const asked: string[] = [];

    model.script((call) => {
      asked.push(userTextOf(call));

      return finish;
    });

    const ask = { ...record, agentId: agent.userId, note: 'Find their branches' };
    const given = await t.owner().assistantWorks.give(ask);

    expect(given).toMatchObject({ status: 'working', agentId: agent.userId });

    await expect(t.owner().assistantWorks.give(ask)).rejects.toMatchObject({ code: 'NOT_ALLOWED' });

    await settle();

    expect(asked[0]).toContain('"Nomin"');
    expect(asked[0]).toContain('What is asked of you: Find their branches');
    expect(await t.owner().assistantWorks.get(record)).toMatchObject({
      status: 'done',
      result: 'Two sites found.',
    });
  });

  it('takes work only for an AI employee, on a record the caller sees', async () => {
    const { id: recordId } = await t.owner().companies.create({ primaryName: 'Tavan' });
    const ask = { recordType: 'company', recordId, note: 'Look' };

    await expect(
      t.owner().assistantWorks.give({ ...ask, agentId: t.ids.owner }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      t.other().assistantWorks.give({ ...ask, agentId: agent.userId }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('starts when it becomes the owner and stops when a person does', async () => {
    const { id: recordId } = await t.owner().customers.create({ firstName: 'Bat' });
    const record = { recordType: 'customer', recordId };

    model.script(
      inSteps({
        tool: 'askTeam',
        input: { text: 'Which Bat?', options: ['The elder', 'The younger'] },
      }),
    );

    await t.owner().customers.update({ id: recordId, ownerId: agent.userId });
    await settle();

    expect(await t.owner().assistantWorks.get(record)).toMatchObject({
      status: 'needs_you',
    });

    await t.owner().customers.update({ id: recordId, ownerId: t.ids.owner });
    await settle();

    expect(await t.owner().assistantWorks.get(record)).toMatchObject({ status: 'stopped' });
  });

  it('passes the work on when another AI employee becomes the owner', async () => {
    const other = await teamAgent(t.owner(), 'Closer');
    const { id: recordId } = await t.owner().companies.create({ primaryName: 'Handed on' });
    const record = { recordType: 'company', recordId };

    model.script(inSteps({ tool: 'askTeam', input: { text: 'Which one?', options: ['A', 'B'] } }));

    for (const { userId } of [agent, other]) {
      await t.owner().companies.update({ id: recordId, ownerId: userId });
      await settle();

      expect(await t.owner().assistantWorks.get(record)).toMatchObject({
        status: 'needs_you',
        agentId: userId,
      });
    }
  });

  it('works only for the owner it has now, whatever it went through', async () => {
    const { id: recordId } = await t.owner().companies.create({ primaryName: 'Back and forth' });

    await t.owner().companies.update({ id: recordId, ownerId: agent.userId });
    await t.owner().companies.update({ id: recordId, ownerId: t.ids.owner });
    await settle();

    expect(await t.owner().assistantWorks.get({ recordType: 'company', recordId })).toBeNull();
  });
});
