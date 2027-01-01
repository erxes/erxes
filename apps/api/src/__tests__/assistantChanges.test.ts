import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, systemOf } from './fakeModel';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';
import { giveEmployeeRole, teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0051';

type Call = { procedure: string; input: Record<string, unknown>; title?: string };

describe('what the assistant changes in a chat', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  /** The assistant makes the calls one after the other, then answers. */
  const askFor = (calls: Call[], api: CoreClient = t.owner(), threadId?: string) => {
    model.script(inSteps(...calls.map((input) => ({ tool: 'callApi', input }))));

    return chat(api, { threadId, message: userMessage('Please'), model: 'kimi-k3' });
  };

  const changesOf = async (threadId: string, api: CoreClient = t.owner()) =>
    (await api.assistant.changes({ id: threadId })).data;

  const undo = async (threadId: string) => {
    const made = await changesOf(threadId);

    return t.owner().assistant.undoChanges({
      id: threadId,
      changeIds: made.flatMap(({ id, canUndo }) => (canUndo ? [id] : [])),
    });
  };

  const newTag = (name: string) => t.owner().tags.create({ type: 'customer', name });

  const tagNames = async () =>
    (await t.owner().tags.list({ type: 'customer' })).data.map((tag) => tag.name);

  const removeTag = async (name: string) => {
    const { id } = await newTag(name);
    const call = { procedure: 'tags.remove', input: { id }, title: `Delete the tag ${name}` };
    const { threadId, view } = await askFor([call]);
    const [change] = await changesOf(threadId);

    return { threadId, view, call, change, id: change?.id ?? '' };
  };

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  describe('that nobody can take back', () => {
    it('waits for the member, who sees what it does by name', async () => {
      const { view, change } = await removeTag('Old');

      expect(resultsOf(view, 'callApi')).toMatchObject([
        { ok: false, code: 'WAITING_FOR_APPROVAL', changeId: change?.id },
      ]);
      expect(change).toMatchObject({
        title: 'Delete the tag Old',
        effect: 'permanent',
        facts: [{ label: 'Tags', value: 'Old' }],
        status: 'waiting',
        canUndo: false,
      });
      expect(await tagNames()).toContain('Old');
    });

    it('runs once when they approve, and the assistant reads what came of it', async () => {
      const { threadId, id } = await removeTag('Stale');
      const decide = () => t.owner().assistant.decideChange({ id, decision: 'approve' });

      expect(await decide()).toMatchObject({ status: 'done' });
      expect(await tagNames()).not.toContain('Stale');

      await expect(decide()).rejects.toMatchObject({ code: 'NOT_ALLOWED' });

      await askFor([], t.owner(), threadId);

      expect(model.chats().map(systemOf).at(-1)).toContain(
        'Delete the tag Stale (tags.remove): approved and done by erxes',
      );
    });

    it('stays undone when they decline', async () => {
      const { id } = await removeTag('Kept');

      expect(await t.owner().assistant.decideChange({ id, decision: 'decline' })).toMatchObject({
        status: 'declined',
      });
      expect(await tagNames()).toContain('Kept');
    });

    it('says why when it fails after all', async () => {
      const { id, call } = await removeTag('Gone already');

      await t.owner().tags.remove({ id: call.input.id });

      const failed = await t.owner().assistant.decideChange({ id, decision: 'approve' });

      expect(failed.status).toBe('failed');
      expect(failed.error).toContain('not found');
    });

    it('is asked about once, until the member always allows it', async () => {
      const { threadId, id, call } = await removeTag('First');

      await askFor([call], t.owner(), threadId);
      expect(await changesOf(threadId)).toHaveLength(1);

      await t.owner().assistant.decideChange({ id, decision: 'always' });

      const second = await newTag('Second');
      await askFor([{ ...call, input: { id: second.id } }]);
      expect(await tagNames()).not.toContain('Second');

      const { data } = await t.owner().assistant.allowances({});

      expect(data).toMatchObject([{ action: 'tags.remove' }]);
      expect((await t.other().assistant.allowances({})).data).toEqual([]);

      await t.owner().assistant.removeAllowance({ id: data[0]?.id ?? '' });
      await removeTag('Third');
      expect(await tagNames()).toContain('Third');
    });

    it('is never asked about for input the API refuses', async () => {
      const { threadId, view } = await askFor([{ procedure: 'tags.remove', input: {} }]);

      expect(resultsOf(view, 'callApi')).toMatchObject([{ ok: false, code: 'BAD_REQUEST' }]);
      expect(await changesOf(threadId)).toEqual([]);
    });

    it('is out of reach for everyone else', async () => {
      const { threadId, id } = await removeTag('Private');

      for (const api of [t.member(), t.other()]) {
        await expect(api.assistant.changes({ id: threadId })).rejects.toMatchObject({
          code: 'NOT_FOUND',
        });
        await expect(api.assistant.decideChange({ id, decision: 'approve' })).rejects.toMatchObject(
          { code: 'NOT_FOUND' },
        );
        await expect(
          api.assistant.undoChanges({ id: threadId, changeIds: [id] }),
        ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      }
    });

    it('asks the team on a work, whose next turn runs after they approve', async () => {
      const agent = await teamAgent(t.owner(), 'Cleaner');

      await giveEmployeeRole(t.owner(), agent.userId, ['contacts.view', 'tags.delete']);

      const { id: recordId } = await t.owner().companies.create({ primaryName: 'Nomin' });
      const record = { recordType: 'company', recordId };
      const tag = await newTag('Unused');

      model.script(
        inSteps(
          {
            tool: 'callApi',
            input: { procedure: 'tags.remove', input: { id: tag.id }, title: 'Delete Unused' },
          },
          { text: 'It waits for you.' },
        ),
      );

      await t.owner().assistantWorks.give({ ...record, agentId: agent.userId, note: 'Clean up' });
      await settle();

      const work = await t.owner().assistantWorks.get(record);

      expect(work).toMatchObject({
        status: 'needs_you',
        question: {
          text: 'Delete Unused',
          options: ['Approve', 'Always allow', 'Decline'],
          approval: { effect: 'permanent', facts: [{ label: 'Tags', value: 'Unused' }] },
        },
      });
      expect(await tagNames()).toContain('Unused');

      model.script(
        inSteps({ tool: 'finishWork', input: { outcome: 'done', summary: 'Deleted.' } }),
      );
      await t.owner().assistantWorks.answer({ id: work?.id ?? '', option: 'Approve' });
      expect(await tagNames()).not.toContain('Unused');

      await settle();
      expect(await t.owner().assistantWorks.get(record)).toMatchObject({ status: 'done' });
    });
  });

  describe('that can be taken back', () => {
    it('goes back to what each record held, the latest first', async () => {
      const { id } = await t.owner().customers.create({ firstName: 'Bat', lastName: 'Erdene' });

      const edit = (firstName: string) => ({
        procedure: 'customers.update',
        input: { id, firstName },
      });

      const { threadId } = await askFor([edit('Bold'), edit('Bayar')]);

      expect(await changesOf(threadId)).toMatchObject([
        { status: 'done', effect: null, canUndo: true },
        { status: 'done', effect: null, canUndo: true },
      ]);

      expect(await undo(threadId)).toEqual({ undone: 2, failed: [] });
      expect(await t.owner().customers.get({ id })).toMatchObject({
        firstName: 'Bat',
        lastName: 'Erdene',
      });
      expect(await changesOf(threadId)).toMatchObject([
        { status: 'undone', canUndo: false },
        { status: 'undone', canUndo: false },
      ]);
    });

    it('stays when someone changed the record since', async () => {
      const { id } = await t.owner().customers.create({ firstName: 'Bat' });

      const { threadId } = await askFor([
        { procedure: 'customers.update', input: { id, firstName: 'Bold' } },
      ]);

      await t.owner().customers.update({ id, firstName: 'Boldoo' });

      expect(await undo(threadId)).toMatchObject({
        undone: 0,
        failed: [{ reason: 'Someone changed it since, so it stays as it is' }],
      });
      expect(await t.owner().customers.get({ id })).toMatchObject({ firstName: 'Boldoo' });
    });

    it('takes what it made away, and brings back what it removed', async () => {
      const { id } = await t.owner().customers.create({ firstName: 'Removed by it' });

      const { threadId } = await askFor([
        { procedure: 'customers.create', input: { firstName: 'Made by it' } },
        { procedure: 'customers.remove', input: { ids: [id] } },
      ]);

      const names = async () =>
        (await t.owner().customers.list({ search: 'by it' })).data.map((row) => row.firstName);

      expect(await names()).toEqual(['Made by it']);
      expect(await undo(threadId)).toEqual({ undone: 2, failed: [] });
      expect(await names()).toEqual(['Removed by it']);
    });

    it('takes a tag off only the records that lacked it', async () => {
      const tag = await newTag('Wholesale');
      const had = await t.owner().customers.create({ firstName: 'Had', tagIds: [tag.id] });
      const lacked = await t.owner().customers.create({ firstName: 'Lacked' });

      const { threadId } = await askFor([
        { procedure: 'customers.tag', input: { ids: [had.id, lacked.id], add: [tag.id] } },
      ]);

      expect(await undo(threadId)).toEqual({ undone: 1, failed: [] });
      expect(await t.owner().customers.get({ id: had.id })).toMatchObject({ tagIds: [tag.id] });
      expect(await t.owner().customers.get({ id: lacked.id })).toMatchObject({ tagIds: [] });
    });
  });
});
