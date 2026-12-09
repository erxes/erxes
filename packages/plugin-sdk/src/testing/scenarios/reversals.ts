import { balanceIn, club, expectError, expectMatch, type LoyaltyScenario } from '../scenarioKit';

// Reversals and members' adjustments.

export const reversalScenarios: LoyaltyScenario[] = [
  {
    name: 'reverse undoes part of an earn, then the rest; past what is left is REVERSE_EXCEEDS',
    run: async (driver) => {
      const { owner, sales } = await club(driver);

      const earned = await sales.loyalty.earn({
        ...owner,
        points: 100,
        dedupeKey: 'order:1:earn',
        targetType: 'order',
        targetId: '1',
      });

      const part = await sales.loyalty.reverse({
        reverses: 'order:1:earn',
        dedupeKey: 'order:1:return:1',
        points: 30,
        note: 'Returned a shirt',
      });

      expectMatch(part.entry, {
        kind: 'reverse',
        amount: -30,
        reversesId: earned.entry.id,
        targetType: 'order',
        targetId: '1',
        note: 'Returned a shirt',
      });
      expectMatch(part.balance, { balance: 70, earnedLifetime: 70 });
      await expectError(
        sales.loyalty.reverse({
          reverses: 'order:1:earn',
          dedupeKey: 'order:1:return:2',
          points: 71,
        }),
        { code: 'REVERSE_EXCEEDS', status: 409, data: { left: 70 } },
      );

      const rest = await sales.loyalty.reverse({
        reverses: 'order:1:earn',
        dedupeKey: 'order:1:return:3',
      });

      expectMatch(rest.entry.amount, -70, 'the rest');
      expectMatch(rest.balance, { balance: 0, earnedLifetime: 0 });
      await expectError(
        sales.loyalty.reverse({ reverses: 'order:1:earn', dedupeKey: 'order:1:return:4' }),
        { code: 'REVERSE_EXCEEDS', status: 409, data: { left: 0 } },
        'nothing left',
      );
      expectMatch(
        (await sales.loyalty.entries({ targetType: 'order', targetId: '1' })).data.map(
          (entry) => entry.amount,
        ),
        [-70, -30, 100],
        'the order',
      );
    },
  },
  {
    name: 'reversing a spend gives the points back; a reversal sent again answers it',
    run: async (driver) => {
      const { owner, sales } = await club(driver);

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:1:earn' });
      await sales.loyalty.spend({ ...owner, points: 40, dedupeKey: 'order:2:points' });

      const call = { reverses: 'order:2:points', dedupeKey: 'order:2:failed', points: 15 };
      const back = await sales.loyalty.reverse(call);

      expectMatch(back.entry, { kind: 'reverse', amount: 15 });
      expectMatch(back.balance, { balance: 75, earnedLifetime: 100 });
      expectMatch((await sales.loyalty.reverse(call)).entry.id, back.entry.id, 'repeat');
      await expectError(
        sales.loyalty.reverse({ ...call, points: 20 }),
        { code: 'DEDUPE_MISMATCH', status: 409 },
        'other points',
      );
    },
  },
  {
    name: 'reversing an earn that was spent goes below zero; later earnings pay it off',
    run: async (driver) => {
      const { owner, sales } = await club(driver);

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:1:earn' });
      await sales.loyalty.spend({ ...owner, points: 80, dedupeKey: 'order:2:points' });

      const reversed = await sales.loyalty.reverse({
        reverses: 'order:1:earn',
        dedupeKey: 'order:1:refund',
      });

      expectMatch(reversed.balance, { balance: -80, earnedLifetime: 0 });
      await expectError(sales.loyalty.spend({ ...owner, points: 1, dedupeKey: 'order:3:points' }), {
        code: 'INSUFFICIENT_POINTS',
        data: { available: 0 },
      });

      const paid = await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:4:earn' });

      expectMatch(paid.balance, { balance: 20, earnedLifetime: 100 });
    },
  },
  {
    name: 'reverse names the caller’s own earn or spend, by its key',
    run: async (driver) => {
      const { owner, sales, other, member, program } = await club(driver);
      const notFound = { code: 'NOT_FOUND', status: 404 };

      await member.loyaltyPrograms.update({ id: program.id, plugins: [...driver.plugins] });
      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:1:earn' });
      await sales.loyalty.reverse({
        reverses: 'order:1:earn',
        dedupeKey: 'order:1:refund',
        points: 10,
      });
      await expectError(
        other.loyalty.reverse({ reverses: 'order:1:earn', dedupeKey: 'x' }),
        notFound,
        'another plugin’s',
      );
      await expectError(
        sales.loyalty.reverse({ reverses: 'no-such-key', dedupeKey: 'y' }),
        notFound,
        'unknown',
      );
      await expectError(
        sales.loyalty.reverse({ reverses: 'order:1:refund', dedupeKey: 'z' }),
        notFound,
        'a reversal',
      );
      expectMatch((await balanceIn(sales, owner)).balance, 90, 'balance');
    },
  },
  {
    name: 'a plugin taken off a programme still reverses its own earns and spends there, nothing else',
    run: async (driver) => {
      const { owner, sales, member, program } = await club(driver);
      const refused = { code: 'SOURCE_NOT_ALLOWED', status: 403 };

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'order:1:earn' });
      await sales.loyalty.spend({ ...owner, points: 30, dedupeKey: 'order:2:points' });
      await member.loyaltyPrograms.update({ id: program.id, plugins: [] });

      await expectError(
        sales.loyalty.earn({ ...owner, points: 1, dedupeKey: 'order:3:earn' }),
        refused,
        'earn',
      );
      await expectError(
        sales.loyalty.spend({ ...owner, points: 1, dedupeKey: 'order:3:points' }),
        refused,
        'spend',
      );
      await expectError(sales.loyalty.setTier({ ...owner, tier: null }), refused, 'setTier');
      await expectError(sales.loyalty.balance(owner), refused, 'read');

      // Its refunds still give back what it took and take back what it gave.
      const back = await sales.loyalty.reverse({
        reverses: 'order:2:points',
        dedupeKey: 'order:2:refund',
      });

      expectMatch(back.entry, { kind: 'reverse', amount: 30, source: driver.plugins[0] });

      const refund = { reverses: 'order:1:earn', dedupeKey: 'order:1:refund', points: 40 };
      const taken = await sales.loyalty.reverse(refund);

      expectMatch(taken.balance, { balance: 60, earnedLifetime: 60 });
      expectMatch((await sales.loyalty.reverse(refund)).entry.id, taken.entry.id, 'repeat');
    },
  },
  {
    name: 'a member adjusts with a reason; taking never leaves the balance below zero',
    run: async (driver) => {
      const { owner, member } = await club(driver);
      const gift = await member.loyalty.adjust({ ...owner, points: 50, reason: 'Birthday gift' });

      expectMatch(gift.entry, {
        kind: 'adjust',
        amount: 50,
        source: 'core',
        note: 'Birthday gift',
        dedupeKey: null,
      });
      expectMatch(gift.entry.createdBy === null, false, 'createdBy');
      expectMatch(gift.balance, { balance: 50, earnedLifetime: 0 });
      await expectError(member.loyalty.adjust({ ...owner, points: -51, reason: 'Typo' }), {
        code: 'INSUFFICIENT_POINTS',
        status: 409,
        data: { available: 50 },
      });

      const keyed = { ...owner, points: -50, reason: 'Typo', dedupeKey: 'fix:1' };
      const taken = await member.loyalty.adjust(keyed);

      expectMatch(taken.balance.balance, 0, 'taken');
      expectMatch((await member.loyalty.adjust(keyed)).entry.id, taken.entry.id, 'repeat');
    },
  },
];
