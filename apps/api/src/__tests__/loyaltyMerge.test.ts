import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { loyaltyChanges } from './loyalty.fixture';
import { useTwoOrgs } from './support';

/** A company's balance in a programme. */
const of = (programId: string, ownerId: string) => ({
  programId,
  ownerType: 'company' as const,
  ownerId,
});

/** Core's contact merges, as they move loyalty points (the customer case is a shared scenario). */
describe('merging owners of loyalty points', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const programme = (name: string, tiers: { key: string; name: string; minPoints?: number }[]) =>
    t.owner().loyaltyPrograms.create({ name, pointValue: 1, plugins: ['hr'], tiers });

  it('moves a company’s points in every programme, in the merge, with one merge entry each', async () => {
    const thresholds = await programme('Thresholds', [
      { key: 'silver', name: 'Silver', minPoints: 100 },
    ]);

    const manual = await programme('Manual', [{ key: 'vip', name: 'VIP' }]);
    const kept = (await t.owner().companies.create({ primaryName: 'Kept LLC' })).id;
    const merged = (await t.owner().companies.create({ primaryName: 'Merged LLC' })).id;

    await t.hr().loyalty.earn({ ...of(thresholds.id, kept), points: 60, dedupeKey: 'k1' });
    await t.hr().loyalty.earn({ ...of(thresholds.id, merged), points: 50, dedupeKey: 'm1' });
    await t.hr().loyalty.spend({ ...of(thresholds.id, merged), points: 20, dedupeKey: 'm2' });
    await t.hr().loyalty.setTier({ ...of(manual.id, merged), tier: 'vip' });

    await t.owner().companies.merge({ ids: [kept, merged], keepId: kept });

    expect(
      (await t.hr().loyalty.balance({ ownerType: 'company', ownerId: kept })).data,
    ).toMatchObject([
      { programId: thresholds.id, balance: 90, earnedLifetime: 110, tier: 'silver' },
      { programId: manual.id, balance: 0, tier: 'vip' },
    ]);
    expect(
      (await t.hr().loyalty.balance({ ownerType: 'company', ownerId: merged })).data,
    ).toMatchObject([
      { balance: 0, earnedLifetime: 0, tier: null, lastActivityAt: null },
      { balance: 0, tier: null },
    ]);
    expect(
      (await t.hr().loyalty.entries({ ownerType: 'company', ownerId: kept, kind: 'merge' })).data,
    ).toMatchObject([
      { amount: 0, source: 'core', targetType: 'company', targetId: merged },
      { amount: 0, source: 'core', targetType: 'company', targetId: merged },
    ]);
    // The merged company's spend is the kept one's now: its key reverses it there.
    expect(
      (await t.hr().loyalty.reverse({ reverses: 'm2', dedupeKey: 'm3' })).balance,
    ).toMatchObject({ ownerId: kept, balance: 110 });
    await expect(
      t.hr().loyalty.earn({ ...of(thresholds.id, merged), points: 1, dedupeKey: 'm4' }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

    const merges = (await loyaltyChanges(t.ids.org)).filter(
      (change) => change.entry?.kind === 'merge',
    );

    expect(merges.map((change) => [change.ownerId, change.previousTier, change.tier])).toEqual(
      expect.arrayContaining([
        [kept, null, 'silver'],
        [kept, null, 'vip'],
      ]),
    );
  });

  it('merges several customers into one, each merged owner in turn', async () => {
    const club = await programme('Club', []);

    const ids = await Promise.all(
      ['Keep', 'Two', 'Three'].map(
        async (firstName) => (await t.owner().customers.create({ firstName })).id,
      ),
    );

    const [keep = '', two = '', three = ''] = ids;

    const customer = (ownerId: string) => ({
      programId: club.id,
      ownerType: 'customer' as const,
      ownerId,
    });

    await t.hr().loyalty.earn({ ...customer(two), points: 20, dedupeKey: 'two' });
    await t.hr().loyalty.earn({ ...customer(three), points: 30, dedupeKey: 'three' });
    await t.owner().customers.merge({ ids: [keep, two, three], keepId: keep });

    expect((await t.hr().loyalty.balance(customer(keep))).data).toMatchObject([
      { balance: 50, earnedLifetime: 50 },
    ]);
    expect(
      (await t.hr().loyalty.entries({ ...customer(keep), kind: 'merge' })).data.map(
        (entry) => entry.targetId,
      ),
    ).toEqual(expect.arrayContaining([two, three]));
  });
});
