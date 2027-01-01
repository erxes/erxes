import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useChangesChat } from './changesChat';
import { adminDb } from './db';

const noting = (body: string) => ({
  trigger: { kind: 'event' as const, event: 'core.customer.created' },
  steps: [{ id: 'note', type: 'action' as const, action: 'core.note.add', input: { body } }],
});

describe('what the assistant changed and can take back', { timeout: 120_000 }, () => {
  const { t, askFor, changesOf, newTag } = useChangesChat('fake-kimi-key-for-tests-0052');

  const undoable = async (threadId: string) =>
    (await changesOf(threadId)).flatMap(({ id, canUndo }) => (canUndo ? [id] : []));

  const undo = async (threadId: string) =>
    t.owner().assistant.undoChanges({ id: threadId, changeIds: await undoable(threadId) });

  beforeAll(async () => {
    for (const key of ['tier', 'region', 'visits'])
      await t.owner().dataFields.create({
        recordType: 'core.customer',
        key,
        label: key,
        type: 'text',
      });
  });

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

  it('leaves the custom fields someone else filled in since', async () => {
    const { id } = await t.owner().customers.create({
      firstName: 'Bat',
      values: { tier: 'Silver', region: 'North' },
    });

    const { threadId } = await askFor([
      { procedure: 'customers.update', input: { id, values: { tier: 'Gold' } } },
    ]);

    await t.owner().customers.update({ id, values: { visits: '3' } });

    expect(await undo(threadId)).toEqual({ undone: 1, failed: [] });
    expect((await t.owner().customers.get({ id })).values).toEqual({
      tier: 'Silver',
      region: 'North',
      visits: '3',
    });
  });

  it('empties the only custom field it filled, and leaves those filled in since', async () => {
    const { id } = await t.owner().customers.create({ firstName: 'Blank' });

    const { threadId } = await askFor([
      { procedure: 'customers.update', input: { id, values: { tier: 'Gold' } } },
    ]);

    await t.owner().customers.update({ id, values: { visits: '3' } });

    expect(await undo(threadId)).toEqual({ undone: 1, failed: [] });

    const { values } = await t.owner().customers.get({ id });

    expect(values['tier'] ?? null).toBeNull();
    expect(values['visits']).toBe('3');
  });

  /** A workflow that ran until the assistant paused it. */
  const pausedByIt = async () => {
    const { id } = await t
      .owner()
      .automations.create({ name: 'Running', definition: noting('hi') });

    await t.owner().automations.activate({ id });

    const { threadId } = await askFor([{ procedure: 'automations.pause', input: { id } }]);

    expect(await t.owner().automations.get({ id })).toMatchObject({ status: 'paused' });

    return { id, threadId };
  };

  it('turns a workflow it paused on again', async () => {
    const { id, threadId } = await pausedByIt();

    expect(await undo(threadId)).toEqual({ undone: 1, failed: [] });
    expect(await t.owner().automations.get({ id })).toMatchObject({ status: 'active' });
  });

  it('puts nothing live that someone wrote in a workflow after it paused it', async () => {
    const { id, threadId } = await pausedByIt();

    await t.owner().automations.update({ id, definition: noting('not ready yet') });

    expect(await undo(threadId)).toMatchObject({
      undone: 0,
      failed: [{ reason: 'Someone changed it since, so it stays as it is' }],
    });
    expect(await t.owner().automations.get({ id })).toMatchObject({
      status: 'paused',
      activeVersion: 1,
    });
  });

  /** A broadcast's schedule, which the assistant changes to weekly: a PUT takes all of it. */
  const madeWeekly = async (rule: { interval: number; maxRuns?: number }) => {
    const { id } = await t.owner().broadcasts.create({ name: 'News', channel: 'email' });
    const base = { id, at: '09:00', startsOn: '2099-01-01', ...rule };

    const before = await t.owner().broadcastSchedules.save({ ...base, frequency: 'day' });

    const { threadId } = await askFor([
      {
        procedure: 'broadcastSchedules.save',
        input: { ...base, frequency: 'week', weekdays: [1] },
      },
    ]);

    expect(await t.owner().broadcastSchedules.get({ id })).toMatchObject({ frequency: 'week' });

    return { id, base, before, threadId };
  };

  it('puts back the whole of what was replaced', async () => {
    const { id, before, threadId } = await madeWeekly({ interval: 2, maxRuns: 5 });

    expect(await undo(threadId)).toEqual({ undone: 1, failed: [] });

    const now = await t.owner().broadcastSchedules.get({ id });

    expect(now).toEqual({ ...before, updatedAt: now?.updatedAt });
  });

  it('replaces nothing that someone set since, in any part of it', async () => {
    const { id, base, threadId } = await madeWeekly({ interval: 2 });

    await t
      .owner()
      .broadcastSchedules.save({ ...base, frequency: 'week', weekdays: [1], maxRuns: 3 });

    expect(await undo(threadId)).toMatchObject({
      undone: 0,
      failed: [{ reason: 'Someone changed it since, so it stays as it is' }],
    });
    expect(await t.owner().broadcastSchedules.get({ id })).toMatchObject({ maxRuns: 3 });
  });

  it('says which removed record could not come back, and tries only that one again', async () => {
    const removed = await Promise.all(
      ['first', 'second'].map((name) =>
        t.owner().customers.create({ firstName: name, primaryEmail: `${name}@bin.mn` }),
      ),
    );

    const ids = removed.map(({ id }) => id);

    const { threadId } = await askFor([{ procedure: 'customers.remove', input: { ids } }]);

    const taker = await t
      .owner()
      .customers.create({ firstName: 'Taker', primaryEmail: 'second@bin.mn' });

    expect(await undo(threadId)).toMatchObject({
      undone: 0,
      failed: [{ reason: 'Its email or phone now belongs to another record' }],
    });
    expect(await t.owner().customers.get({ id: ids[0] ?? '' })).toMatchObject({
      firstName: 'first',
    });

    await t.owner().customers.remove({ ids: [taker.id] });

    expect(await undo(threadId)).toEqual({ undone: 1, failed: [] });
    expect(await t.owner().customers.get({ id: ids[1] ?? '' })).toMatchObject({
      firstName: 'second',
    });
  });

  it('is done once when asked twice at a time', async () => {
    const { id } = await t.owner().customers.create({ firstName: 'Bat' });

    const { threadId } = await askFor([
      { procedure: 'customers.update', input: { id, firstName: 'Bold' } },
    ]);

    const both = { id: threadId, changeIds: await undoable(threadId) };

    const answers = await Promise.all(
      [both, both].map((asked) => t.owner().assistant.undoChanges(asked)),
    );

    expect(answers.toSorted((a, b) => b.undone - a.undone)).toEqual([
      { undone: 1, failed: [] },
      { undone: 0, failed: [] },
    ]);
    expect(await t.owner().customers.get({ id })).toMatchObject({ firstName: 'Bat' });
  });

  it('can be asked for again once erxes went down with it', async () => {
    const { id } = await t.owner().customers.create({ firstName: 'Bat' });

    const { threadId } = await askFor([
      { procedure: 'customers.update', input: { id, firstName: 'Bold' } },
    ]);

    const begunAgo = (minutes: number) =>
      adminDb().execute(
        sql`update core_assistant_changes set undoing_at = now() - make_interval(mins => ${minutes}) where thread_id = ${threadId}`,
      );

    await begunAgo(1);
    expect(await changesOf(threadId)).toMatchObject([{ status: 'done', canUndo: false }]);

    await begunAgo(31);
    expect(await undo(threadId)).toEqual({ undone: 1, failed: [] });
    expect(await t.owner().customers.get({ id })).toMatchObject({ firstName: 'Bat' });
    expect(await changesOf(threadId)).toMatchObject([{ status: 'undone' }]);
  });

  it('keeps what it made once someone worked on it', async () => {
    const { threadId } = await askFor([
      { procedure: 'customers.create', input: { firstName: 'Worked on' } },
    ]);

    const { data } = await t.owner().customers.list({ search: 'Worked on' });

    await t.owner().customers.update({ id: data[0]?.id ?? '', lastName: 'Since' });

    expect(await undo(threadId)).toMatchObject({ undone: 0, failed: [{}] });
    expect((await t.owner().customers.list({ search: 'Worked on' })).data).toHaveLength(1);
  });

  it('offers nothing to take back when nothing changed', async () => {
    const { id } = await t.owner().customers.create({ firstName: 'In the bin' });

    await t.owner().customers.remove({ ids: [id] });

    const automation = await t.owner().automations.create({
      name: 'Never turned on',
      definition: {
        trigger: { kind: 'manual' },
        steps: [{ id: 'note', type: 'action', action: 'core.note.add', input: { body: 'hi' } }],
      },
    });

    const { threadId } = await askFor([
      { procedure: 'customers.remove', input: { ids: [id] } },
      { procedure: 'automations.pause', input: { id: automation.id } },
    ]);

    expect((await changesOf(threadId)).filter(({ canUndo }) => canUndo)).toEqual([]);
    expect((await t.owner().trash.list({})).data.map((row) => row.recordId)).toContain(id);
  });
});
