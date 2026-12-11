import { monthsLater } from '@erxes/core-contract';
import { balanceIn, club, expectError, expectMatch, type LoyaltyScenario } from '../scenarioKit';

// Earning and spending: repeats, refusals, and who may write where.

export const writeScenarios: LoyaltyScenario[] = [
  {
    name: 'earn gives points that expire expiryMonths later; the same key again answers the first entry',
    run: async (driver) => {
      const { owner, sales } = await club(driver, { expiryMonths: 12 });

      const call = {
        ...owner,
        points: 100,
        dedupeKey: 'order:1:earn',
        targetType: 'order',
        targetId: '1',
      };

      const first = await sales.loyalty.earn(call);

      expectMatch(first.entry, {
        ...owner,
        kind: 'earn',
        amount: 100,
        reversesId: null,
        dedupeKey: 'order:1:earn',
        targetType: 'order',
        targetId: '1',
        createdBy: null,
      });
      expectMatch(
        first.entry.expiresAt,
        monthsLater(new Date(first.entry.createdAt), 12).toISOString(),
        'expiresAt',
      );
      expectMatch(first.balance, { ...owner, balance: 100, earnedLifetime: 100, tier: null });
      expectMatch(first.balance.nextExpiry, { points: 100, at: first.entry.expiresAt });
      expectMatch(first.balance.lastActivityAt === null, false, 'lastActivityAt');

      const again = await sales.loyalty.earn(call);

      expectMatch(again, { entry: { id: first.entry.id }, balance: { balance: 100 } }, 'repeat');

      const page = await sales.loyalty.entries({ ownerType: 'customer', ownerId: owner.ownerId });

      expectMatch(page.data, [{ id: first.entry.id }], 'entries');
    },
  },
  {
    name: 'a key sent again with another kind, programme, owner or points is DEDUPE_MISMATCH',
    run: async (driver) => {
      const { owner, member, sales, program } = await club(driver);

      const second = await member.loyaltyPrograms.create({
        name: 'Second',
        pointValue: 1,
        plugins: program.plugins,
      });

      const someoneElse = await driver.owner('customer');
      const mismatch = { code: 'DEDUPE_MISMATCH', status: 409 };

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'k1' });
      await expectError(
        sales.loyalty.earn({ ...owner, points: 99, dedupeKey: 'k1' }),
        mismatch,
        'points',
      );
      await expectError(
        sales.loyalty.spend({ ...owner, points: 100, dedupeKey: 'k1' }),
        mismatch,
        'kind',
      );
      await expectError(
        sales.loyalty.earn({ ...owner, ownerId: someoneElse, points: 100, dedupeKey: 'k1' }),
        mismatch,
        'owner',
      );
      await expectError(
        sales.loyalty.earn({ ...owner, programId: second.id, points: 100, dedupeKey: 'k1' }),
        mismatch,
        'programme',
      );
      expectMatch((await balanceIn(sales, owner)).balance, 100, 'balance');
    },
  },
  {
    name: 'spend takes points; more than the balance is INSUFFICIENT_POINTS with what is available',
    run: async (driver) => {
      const { owner, sales } = await club(driver);

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:1:earn' });

      const spent = await sales.loyalty.spend({
        ...owner,
        points: 30,
        dedupeKey: 'order:2:points',
      });

      expectMatch(spent.entry, { kind: 'spend', amount: -30, expiresAt: null });
      expectMatch(spent.balance, { balance: 70, earnedLifetime: 100 });
      await expectError(
        sales.loyalty.spend({ ...owner, points: 71, dedupeKey: 'order:3:points' }),
        {
          code: 'INSUFFICIENT_POINTS',
          status: 409,
          data: { available: 70 },
        },
      );
      expectMatch((await balanceIn(sales, owner)).balance, 70, 'balance');
    },
  },
  {
    name: 'a plugin earns, spends and reads only in programmes that name it',
    run: async (driver) => {
      const { owner, other } = await club(driver);
      const refused = { code: 'SOURCE_NOT_ALLOWED', status: 403 };

      await expectError(
        other.loyalty.earn({ ...owner, points: 1, dedupeKey: 'x1' }),
        refused,
        'earn',
      );
      await expectError(
        other.loyalty.spend({ ...owner, points: 1, dedupeKey: 'x2' }),
        refused,
        'spend',
      );
      await expectError(other.loyalty.balance(owner), refused, 'balance');
      await expectError(
        other.loyalty.entries({ ...owner, programId: owner.programId }),
        refused,
        'entries',
      );
      await expectError(other.loyalty.setTier({ ...owner, tier: null }), refused, 'setTier');
      expectMatch(
        (await other.loyalty.balance({ ownerType: 'customer', ownerId: owner.ownerId })).data,
        [],
        'its own programmes',
      );
    },
  },
  {
    name: 'an owner or programme the organisation does not have is NOT_FOUND',
    run: async (driver) => {
      const { owner, sales, member } = await club(driver);
      const nobody = await driver.unknownOwner('customer');
      const notFound = { code: 'NOT_FOUND', status: 404 };

      await expectError(
        sales.loyalty.earn({ ...owner, ownerId: nobody, points: 1, dedupeKey: 'a' }),
        notFound,
      );
      await expectError(
        sales.loyalty.earn({ ...owner, programId: 'no-such-programme', points: 1, dedupeKey: 'b' }),
        notFound,
      );
      await expectError(
        member.loyalty.adjust({ ...owner, ownerId: nobody, points: 5, reason: 'Gift' }),
        notFound,
      );
    },
  },
  {
    name: 'an archived programme takes no earn, spend, adjust or setTier; reversals still go through',
    run: async (driver) => {
      const { owner, member, sales, program } = await club(driver, {
        tiers: [{ key: 'vip', name: 'VIP' }],
      });

      const archived = { code: 'PROGRAM_ARCHIVED', status: 409 };

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:1:earn' });
      await member.loyaltyPrograms.archive({ id: program.id });
      await expectError(
        sales.loyalty.earn({ ...owner, points: 1, dedupeKey: 'a' }),
        archived,
        'earn',
      );
      await expectError(
        sales.loyalty.spend({ ...owner, points: 1, dedupeKey: 'b' }),
        archived,
        'spend',
      );
      await expectError(
        member.loyalty.adjust({ ...owner, points: 1, reason: 'x' }),
        archived,
        'adjust',
      );
      await expectError(sales.loyalty.setTier({ ...owner, tier: 'vip' }), archived, 'setTier');

      const reversed = await sales.loyalty.reverse({ reverses: 'order:1:earn', dedupeKey: 'r1' });

      expectMatch(reversed.balance, { balance: 0 });
      expectMatch(
        (await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:1:earn' })).balance,
        { balance: 0 },
        'a repeat still answers',
      );
    },
  },
];
