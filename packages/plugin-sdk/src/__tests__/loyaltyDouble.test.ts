import { isDefinedError } from '@orpc/client';
import { describe, expect, it } from 'vite-plus/test';
import { expiryFuzz, type LoyaltyDriver, loyaltyDouble, loyaltyScenarios } from '../testing';

const ORG = 'org-a';

/**
 * The double behind the scenarios: one organisation, the plugins `sales` and `shop`, its clock
 * on the last day of a month so month arithmetic clamps.
 */
const doubleDriver = (): LoyaltyDriver => {
  const double = loyaltyDouble({ now: new Date('2026-01-31T09:00:00.000Z') });
  let owners = 0;

  const newOwner = () => {
    owners += 1;

    return `owner-${owners}`;
  };

  return {
    plugins: ['sales', 'shop'],
    plugin: (plugin) => double.forOrg(ORG, { plugin }),
    member: () => double.forOrg(ORG, { member: 'member-1' }),
    owner: () => Promise.resolve(newOwner()),
    unknownOwner: (ownerType) => {
      const ownerId = newOwner();

      double.unknownOwner(ORG, { ownerType, ownerId });

      return Promise.resolve(ownerId);
    },
    now: () => Promise.resolve(double.now()),
    advance: (by) => Promise.resolve(double.advance(by)),
    daily: () => Promise.resolve(double.runDaily()),
    merge: (ownerType, keepId, mergedId) =>
      Promise.resolve(double.merge(ORG, { ownerType, keepId, mergedId })),
    changed: () => Promise.resolve(double.changed(ORG)),
  };
};

describe('the loyalty double (@erxes/plugin-sdk/testing)', () => {
  it.each(loyaltyScenarios)('answers as core does: $name', async (scenario) => {
    await expect(scenario.run(doubleDriver())).resolves.toBeUndefined();
  });

  it('never expires more than a lots model would, by any daily run', async () => {
    const seen = await expiryFuzz(doubleDriver(), { runs: 90, steps: 60, seed: 20_261_208 });

    // Not vacuous: points expired, sometimes as lots would, sometimes later.
    expect(seen.expired).toBeGreaterThan(1000);
    expect(seen.later).toBeGreaterThan(0);
    expect(seen.later).toBeLessThan(seen.dailies);
  });

  it('spreads into a fake core.forOrg, one organisation apart from another', async () => {
    const double = loyaltyDouble();
    const products = { list: () => Promise.resolve({ data: [] }) };

    const core = {
      forOrg: (orgId: string) => ({ products, ...double.forOrg(orgId, { plugin: 'sales' }) }),
    };

    const program = await double.addProgram(ORG, {
      name: 'Club',
      pointValue: 100,
      plugins: ['sales'],
    });

    const owner = { programId: program.id, ownerType: 'customer' as const, ownerId: 'c1' };

    await core.forOrg(ORG).loyalty.earn({ ...owner, points: 120, dedupeKey: 'order:1:earn' });

    expect(double.entries(ORG)).toMatchObject([{ kind: 'earn', amount: 120, source: 'sales' }]);
    expect(double.balances(ORG)).toMatchObject([{ ...owner, balance: 120 }]);
    expect(double.changed(ORG)).toMatchObject([{ ...owner, balance: 120, entry: { amount: 120 } }]);
    await expect(core.forOrg('org-b').loyalty.balance(owner)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(double.entries('org-b')).toEqual([]);
  });

  it('refuses a plugin without the scope and a member without the permission', async () => {
    const double = loyaltyDouble();

    const program = await double.addProgram(ORG, {
      name: 'Club',
      pointValue: 1,
      plugins: ['sales'],
    });

    const owner = { programId: program.id, ownerType: 'company' as const, ownerId: 'co1' };
    const reader = double.forOrg(ORG, { plugin: 'sales', scopes: ['loyalty:read'] });
    const viewer = double.forOrg(ORG, { member: 'u1', permissions: ['loyalty.view'] });

    await expect(reader.loyalty.balance(owner)).resolves.toMatchObject({ data: [{ balance: 0 }] });
    await expect(
      reader.loyalty.earn({ ...owner, points: 1, dedupeKey: 'k' }),
    ).rejects.toMatchObject({ code: 'SCOPE_REQUIRED', status: 403 });
    await expect(
      viewer.loyalty.adjust({ ...owner, points: 1, reason: 'Gift' }),
    ).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
      status: 403,
      data: { permission: 'loyalty.adjust' },
    });
  });

  it('answers input the contract refuses with INVALID_INPUT and its issues, a defined error', async () => {
    const double = loyaltyDouble();
    const sales = double.forOrg(ORG, { plugin: 'sales' });

    const error = await sales.loyalty
      .earn({ programId: 'p', ownerType: 'customer', ownerId: 'c', points: 0, dedupeKey: 'k' })
      .catch((caught: unknown) => caught);

    expect(isDefinedError(error)).toBe(true);
    expect(error).toMatchObject({
      code: 'INVALID_INPUT',
      status: 400,
      data: { issues: [{ path: ['points'] }] },
    });
  });

  it('keeps time where it is told and moves it in calendar months', () => {
    const double = loyaltyDouble({ now: new Date('2026-01-31T09:00:00.000Z') });

    double.advance({ months: 1 });
    expect(double.now().toISOString()).toBe('2026-02-28T09:00:00.000Z');
    double.advance({ days: 1, hours: 2 });
    expect(double.now().toISOString()).toBe('2026-03-01T11:00:00.000Z');
    double.setNow('2027-06-30T00:00:00.000Z');
    expect(double.now().toISOString()).toBe('2027-06-30T00:00:00.000Z');
  });
});
