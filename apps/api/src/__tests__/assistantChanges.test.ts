import { assistantChanges, auditLogs, withSystem } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { sweepChanges } from '~/modules/assistant/changes/changes.service';
import { resultsOf } from './assistantChat';
import { useChangesChat } from './changesChat';
import { adminDb } from './db';
import { inSteps, systemOf, userTextOf } from './fakeModel';
import { settle } from './settle';
import { giveEmployeeRole, teamAgent } from './teamAgent';

describe('what the assistant changes in a chat', { timeout: 120_000 }, () => {
  const { t, model, askFor, changesOf, newTag } = useChangesChat('fake-kimi-key-for-tests-0051');

  const tagNames = async () =>
    (await t.owner().tags.list({ type: 'customer' })).data.map((tag) => tag.name);

  const removeTag = async (name: string) => {
    const { id } = await newTag(name);
    const call = { procedure: 'tags.remove', input: { id }, title: `Delete the tag ${name}` };
    const { threadId, view } = await askFor([call]);
    const [change] = await changesOf(threadId);

    return { threadId, view, call, change, id: change?.id ?? '' };
  };

  /** An AI employee's work that asks to delete the tag. */
  const askingWork = async (name: string) => {
    const agent = await teamAgent(t.owner(), `Cleans ${name}`);

    await giveEmployeeRole(t.owner(), agent.userId, ['contacts.view', 'tags.delete']);

    const { id: recordId } = await t.owner().companies.create({ primaryName: name });
    const record = { recordType: 'company', recordId };
    const { id } = await newTag(name);

    model().script(
      inSteps(
        {
          tool: 'callApi',
          input: { procedure: 'tags.remove', input: { id }, title: `Delete ${name}` },
        },
        { text: 'It waits for you.' },
      ),
    );

    await t.owner().assistantWorks.give({ ...record, agentId: agent.userId, note: 'Clean up' });
    await settle();

    const read = () => t.owner().assistantWorks.get(record);
    const work = await read();

    model().script(
      inSteps({ tool: 'finishWork', input: { outcome: 'done', summary: 'Deleted.' } }),
    );

    const changeId = work?.question?.approval?.changeId;

    return {
      work,
      read,
      changeId,
      answer: (option: string, about = changeId) =>
        t.owner().assistantWorks.answer({ id: work?.id ?? '', option, changeId: about }),
    };
  };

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

      await expect(decide()).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

      await askFor([], t.owner(), threadId);

      expect(model().chats().map(systemOf).at(-1)).toContain(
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

      const audited = await adminDb()
        .select({ action: auditLogs.action, actorId: auditLogs.actorId })
        .from(auditLogs)
        .where(eq(auditLogs.targetId, data[0]?.id ?? ''))
        .orderBy(auditLogs.createdAt);

      expect(audited).toEqual([
        { action: 'assistant.always_allowed', actorId: t.ids.owner },
        { action: 'assistant.always_allowed_ended', actorId: t.ids.owner },
      ]);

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
        for (const refused of [
          () => api.assistant.changes({ id: threadId }),
          () => api.assistant.decideChange({ id, decision: 'approve' }),
          () => api.assistant.undoChanges({ id: threadId, changeIds: [id] }),
        ])
          await expect(refused()).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
      }
    });

    it('asks the team on a work, whose next turn runs after they approve', async () => {
      const { work, read, answer } = await askingWork('Unused');

      expect(work).toMatchObject({
        status: 'needs_you',
        question: {
          text: 'Delete Unused',
          options: ['Approve', 'Always allow', 'Decline'],
          approval: { effect: 'permanent', facts: [{ label: 'Tags', value: 'Unused' }] },
        },
      });
      expect(await tagNames()).toContain('Unused');

      await expect(answer('Approve', 'another-change')).rejects.toMatchObject({
        status: 403,
        code: 'NOT_ALLOWED',
      });
      expect(await tagNames()).toContain('Unused');

      await answer('Approve');
      expect(await tagNames()).not.toContain('Unused');

      await settle();
      expect(await read()).toMatchObject({ status: 'done' });
    });

    it('takes words as an answer that approves nothing, which the AI employee reads', async () => {
      const { read, answer } = await askingWork('Seasonal');

      await answer('Keep it until spring');
      await settle();

      expect(userTextOf(model().chats().at(-1))).toContain('Keep it until spring');
      expect(await read()).toMatchObject({ status: 'done' });
      expect(await tagNames()).toContain('Seasonal');
    });

    it('lets a work go on after erxes went down with its change, never making it twice', async () => {
      const { read, answer, changeId } = await askingWork('Interrupted');

      const approvedAt = async (decidedAt: Date) => {
        await adminDb()
          .update(assistantChanges)
          .set({ status: 'approved', decidedAt })
          .where(eq(assistantChanges.id, changeId ?? ''));
        await withSystem('test: cleanup', (tx) => sweepChanges(tx));
      };

      await approvedAt(new Date());
      await expect(answer('Approve')).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });
      expect(await read()).toMatchObject({ status: 'needs_you' });

      await approvedAt(new Date(Date.now() - 3600 * 1000));
      await answer('Approve');
      await settle();

      expect(model().chats().map(systemOf).at(-1)).toContain('check if it happened');
      expect(await read()).toMatchObject({ status: 'done' });
      expect(await tagNames()).toContain('Interrupted');
    });
  });
});
