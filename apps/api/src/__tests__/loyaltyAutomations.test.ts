import { runAs, withOrg } from '@erxes/core-db';
import { describe, expect, it } from 'vite-plus/test';
import { coreAction } from '~/modules/automations/actions/catalog';
import { automationMember } from '~/modules/automations/runs';
import { action, forCustomer, useAutomations } from './automations.fixture';
import { useTestDatabase } from './db';
import { settle } from './settle';

describe('loyalty points given by automations', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useAutomations();

  const programme = (name: string) =>
    t.owner().loyaltyPrograms.create({ name, pointValue: 100, expiryMonths: 12 });

  /** The step's action again, for the same run and step, as the engine's retry runs it. */
  const runAgain = async (
    step: { automation: { id: string; name: string }; runId: string; stepId: string },
    subject: string,
    input: Record<string, unknown>,
    userId = t.ids.owner,
  ) => {
    const found = coreAction('core.loyalty.give_points');

    if (!found || !('run' in found)) throw new Error('give_points is not a core action');

    const member = await automationMember(t.ids.org, userId);

    return withOrg(t.ids.org, (tx) =>
      runAs(member, () =>
        found.run({
          tx,
          orgId: t.ids.org,
          automation: step.automation,
          run: { id: step.runId, depth: 0 },
          step: { id: step.stepId },
          subject: { type: 'customer', id: subject },
          input,
          context: {},
        }),
      ),
    );
  };

  it('offers the organisation’s programmes as the step’s choices', async () => {
    const club = await programme('Club');
    const { actions } = await t.owner().automations.catalog({});
    const give = actions.find((item) => item.type === 'core.loyalty.give_points');

    expect(give?.fields.find((field) => field.key === 'programId')?.options).toEqual([
      { value: club.id, label: 'Club' },
    ]);
    // Another organisation's step offers its own programmes only.
    expect(
      (await t.other().automations.catalog({})).actions
        .find((item) => item.type === 'core.loyalty.give_points')
        ?.fields.find((field) => field.key === 'programId')?.options,
    ).toEqual([]);
  });

  it('gives the run’s customer points as core, keyed by the run and the step, once', async () => {
    const welcome = await programme('Welcome');
    const input = { programId: welcome.id, points: 25 };

    const id = await t.active(
      'Welcome gift',
      forCustomer('Lucky', [action('give', 'core.loyalty.give_points', input)]),
    );

    const customer = await t.owner().customers.create({ firstName: 'Lucky' });

    await settle();

    const { run } = await t.onlyRun(id);

    expect(run.status).toBe('succeeded');

    const owner = { ownerType: 'customer' as const, ownerId: customer.id };
    const { data } = await t.owner().loyalty.entries({ ...owner, programId: welcome.id });

    expect(data).toEqual([
      expect.objectContaining({
        kind: 'earn',
        amount: 25,
        source: 'core',
        dedupeKey: `automation:${run.id}:give`,
        note: 'Welcome gift',
        createdBy: null,
      }),
    ]);
    expect(data[0]?.expiresAt).not.toBeNull();
    expect(await t.outputsOf(id)).toEqual({
      give: { entryId: data[0]?.id, points: 25, balance: 25 },
    });

    // The step again (a retry) gives nothing more.
    const step = { automation: { id, name: 'Welcome gift' }, runId: run.id, stepId: 'give' };

    expect(await runAgain(step, customer.id, input)).toEqual({
      entryId: data[0]?.id,
      points: 25,
      balance: 25,
    });
    expect((await t.owner().loyalty.balance({ ...owner, programId: welcome.id })).data).toEqual([
      expect.objectContaining({ balance: 25, earnedLifetime: 25 }),
    ]);
  });

  it('fails the step for good where it can’t give: an archived programme, a member who may not', async () => {
    const closed = await programme('Closed');

    await t.owner().loyaltyPrograms.archive({ id: closed.id });

    const id = await t.active(
      'Closed gift',
      forCustomer('Late', [
        action('give', 'core.loyalty.give_points', { programId: closed.id, points: 5 }),
      ]),
    );

    const late = await t.owner().customers.create({ firstName: 'Late' });

    await settle();

    const [failed] = await t.runsOf(id);

    expect(failed).toMatchObject({ status: 'failed' });
    expect(failed?.error).toContain('archived');

    // A member without loyalty.adjust gives no points by automation either.
    const open = await programme('Open');
    const step = { automation: { id, name: 'Closed gift' }, runId: 'run-x', stepId: 'give' };

    await expect(
      runAgain(step, late.id, { programId: open.id, points: 5 }, t.ids.member),
    ).rejects.toMatchObject({ code: 'NOT_ALLOWED', data: { permission: 'loyalty.adjust' } });
    expect(
      (await t.owner().loyalty.entries({ ownerType: 'customer', ownerId: late.id })).data,
    ).toEqual([]);
  });
});
