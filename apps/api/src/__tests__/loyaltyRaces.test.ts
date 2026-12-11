import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

/** The codes of the calls that failed, and how many succeeded. */
const outcomes = (results: PromiseSettledResult<unknown>[]) => ({
  succeeded: results.filter((result) => result.status === 'fulfilled').length,
  refused: results.flatMap((result) =>
    result.status === 'rejected' && result.reason instanceof Error && 'code' in result.reason
      ? [String(result.reason.code)]
      : [],
  ),
});

/** Writes at the same moment: each takes the owner's balance row in turn. */
describe('loyalty writes at once', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** A programme hr may use, a new customer, and `points` earned. */
  const funded = async (points: number) => {
    const program = await t.owner().loyaltyPrograms.create({
      name: 'Club',
      pointValue: 1,
      plugins: ['hr'],
    });

    const customer = await t.owner().customers.create({ firstName: 'Bat' });
    const owner = { programId: program.id, ownerType: 'customer' as const, ownerId: customer.id };

    if (points > 0) {
      await t.hr().loyalty.earn({ ...owner, points, dedupeKey: `seed:${customer.id}` });
    }

    return owner;
  };

  it('never overdraws: of spends sent together, only what the balance covers goes through', async () => {
    const owner = await funded(100);

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, index) =>
        t.hr().loyalty.spend({ ...owner, points: 30, dedupeKey: `spend:${index}` }),
      ),
    );

    expect(outcomes(results)).toEqual({
      succeeded: 3,
      refused: Array.from({ length: 7 }, () => 'INSUFFICIENT_POINTS'),
    });

    const [balance] = (await t.hr().loyalty.balance(owner)).data;

    expect(balance).toMatchObject({ balance: 10 });
    expect((await t.hr().loyalty.entries({ ...owner, kind: 'spend' })).data).toHaveLength(3);
  });

  it('writes a key sent several times at once once, and answers each with it', async () => {
    const owner = await funded(0);

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        t.hr().loyalty.earn({ ...owner, points: 40, dedupeKey: 'order:7:earn' }),
      ),
    );

    expect(new Set(results.map((result) => result.entry.id)).size).toBe(1);
    expect((await t.hr().loyalty.entries({ ...owner, kind: 'earn' })).data).toHaveLength(1);
    expect((await t.hr().loyalty.balance(owner)).data).toMatchObject([{ balance: 40 }]);
  });

  it('gives a key two owners race for to one of them; the other is told it is taken', async () => {
    const first = await funded(0);

    const second = {
      ...first,
      ownerId: (await t.owner().customers.create({ firstName: 'Dorj' })).id,
    };

    const results = await Promise.allSettled(
      [first, second].map((owner) =>
        t.hr().loyalty.earn({ ...owner, points: 5, dedupeKey: 'order:8:earn' }),
      ),
    );

    expect(outcomes(results)).toEqual({ succeeded: 1, refused: ['DEDUPE_MISMATCH'] });
  });

  it('reverses no more than is left when reversals come together', async () => {
    const owner = await funded(100);

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, (_, index) =>
        t.hr().loyalty.reverse({
          reverses: `seed:${owner.ownerId}`,
          dedupeKey: `refund:${index}`,
          points: 40,
        }),
      ),
    );

    expect(outcomes(results)).toEqual({
      succeeded: 2,
      refused: ['REVERSE_EXCEEDS', 'REVERSE_EXCEEDS'],
    });
    expect((await t.hr().loyalty.balance(owner)).data).toMatchObject([
      { balance: 20, earnedLifetime: 20 },
    ]);
  });
});
