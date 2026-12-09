import { balanceIn, club, expectError, expectMatch, type LoyaltyScenario } from '../scenarioKit';

// Contacts merging, and what the reads and the event answer.

export const mergeScenarios: LoyaltyScenario[] = [
  {
    name: 'a merge moves the entries, adds the balances, keeps the later activity, writes one merge entry',
    run: async (driver) => {
      const { owner, sales } = await club(driver, { expiryMonths: 12 });
      const merged = await driver.owner('customer');
      const other = { ...owner, ownerId: merged };

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'kept:earn' });
      await driver.advance({ days: 1 });

      const later = await sales.loyalty.earn({ ...other, points: 50, dedupeKey: 'merged:earn' });

      await driver.merge('customer', owner.ownerId, merged);

      expectMatch(await balanceIn(sales, owner), {
        balance: 150,
        earnedLifetime: 150,
        lastActivityAt: later.balance.lastActivityAt,
      });
      expectMatch(await balanceIn(sales, other), { balance: 0, earnedLifetime: 0 }, 'merged');

      const page = await sales.loyalty.entries({ ownerType: 'customer', ownerId: owner.ownerId });

      expectMatch(
        page.data.map((entry) => [entry.kind, entry.amount, entry.targetType, entry.targetId]),
        [
          ['merge', 0, 'customer', merged],
          ['earn', 50, null, null],
          ['earn', 100, null, null],
        ],
        'entries',
      );
      expectMatch(
        (await sales.loyalty.reverse({ reverses: 'merged:earn', dedupeKey: 'merged:refund' }))
          .balance,
        { ownerId: owner.ownerId, balance: 100 },
        'the merged owner’s earn reversed',
      );
      await expectError(
        sales.loyalty.earn({ ...other, points: 1, dedupeKey: 'merged:again' }),
        { code: 'NOT_FOUND', status: 404 },
        'the merged owner is gone',
      );
    },
  },
  {
    name: 'a merge rechecks threshold tiers, and keeps the kept owner’s tier set by hand, else the merged one’s',
    run: async (driver) => {
      const { owner, sales, member } = await club(driver, {
        tiers: [{ key: 'silver', name: 'Silver', minPoints: 100 }],
      });

      const manual = await member.loyaltyPrograms.create({
        name: 'Manual',
        pointValue: 1,
        plugins: [driver.plugins[0]],
        tiers: [
          { key: 'regular', name: 'Regular' },
          { key: 'vip', name: 'VIP' },
        ],
      });

      const merged = await driver.owner('customer');
      const third = await driver.owner('customer');
      const kept = { ...owner, programId: manual.id };

      await sales.loyalty.earn({ ...owner, points: 80, dedupeKey: 'a' });
      await sales.loyalty.earn({ ...owner, ownerId: merged, points: 50, dedupeKey: 'b' });
      await sales.loyalty.setTier({ ...kept, ownerId: merged, tier: 'vip' });
      await driver.merge('customer', owner.ownerId, merged);
      expectMatch(
        await balanceIn(sales, owner),
        { earnedLifetime: 130, tier: 'silver' },
        'thresholds',
      );
      expectMatch((await balanceIn(sales, kept)).tier, 'vip', 'the merged one’s');
      await sales.loyalty.setTier({ ...kept, tier: 'regular' });
      await sales.loyalty.setTier({ ...kept, ownerId: third, tier: 'vip' });
      await driver.merge('customer', owner.ownerId, third);
      expectMatch((await balanceIn(sales, kept)).tier, 'regular', 'the kept one’s');
    },
  },
  {
    name: 'every write publishes core.loyalty.changed with the balance and the entry; a repeat publishes nothing',
    run: async (driver) => {
      const { owner, sales } = await club(driver);
      const earned = await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e1' });

      await sales.loyalty.earn({ ...owner, points: 100, dedupeKey: 'e1' });
      await sales.loyalty.spend({ ...owner, points: 10, dedupeKey: 's1' });

      const changes = (await driver.changed()).filter(
        (change) => change.programId === owner.programId,
      );

      expectMatch(changes, [
        {
          ...owner,
          balance: 100,
          tier: null,
          previousTier: null,
          entry: { id: earned.entry.id, kind: 'earn' },
        },
        { ...owner, balance: 90, entry: { kind: 'spend', amount: -10 } },
      ]);
    },
  },
  {
    name: 'balance lists the live programmes the caller may see, with zeros where nothing was written',
    run: async (driver) => {
      const { owner, sales, member, program } = await club(driver);

      const second = await member.loyaltyPrograms.create({
        name: 'Second',
        pointValue: 1,
        plugins: [driver.plugins[0]],
      });

      const archived = await member.loyaltyPrograms.create({
        name: 'Archived',
        pointValue: 1,
        plugins: [driver.plugins[0]],
      });

      await member.loyaltyPrograms.archive({ id: archived.id });
      await sales.loyalty.earn({ ...owner, points: 10, dedupeKey: 'e1' });

      const { data } = await sales.loyalty.balance({
        ownerType: 'customer',
        ownerId: owner.ownerId,
      });

      expectMatch(data, [
        { programId: program.id, balance: 10 },
        {
          programId: second.id,
          balance: 0,
          earnedLifetime: 0,
          tier: null,
          nextExpiry: null,
          lastActivityAt: null,
        },
      ]);
      expectMatch(
        (await balanceIn(sales, { ...owner, programId: archived.id })).programId,
        archived.id,
        'an archived one by its id',
      );
    },
  },
  {
    name: 'entries come newest first, by owner or by record, a page at a time; one of them is required',
    run: async (driver) => {
      const { owner, sales } = await club(driver);
      const byOwner = { ownerType: 'customer' as const, ownerId: owner.ownerId };

      await sales.loyalty.earn({
        ...owner,
        points: 10,
        dedupeKey: 'e1',
        targetType: 'order',
        targetId: 'A',
      });
      await sales.loyalty.earn({
        ...owner,
        points: 20,
        dedupeKey: 'e2',
        targetType: 'order',
        targetId: 'B',
      });
      await sales.loyalty.spend({
        ...owner,
        points: 5,
        dedupeKey: 's1',
        targetType: 'order',
        targetId: 'B',
      });
      await expectError(
        sales.loyalty.entries({}),
        { code: 'INVALID_INPUT', status: 400 },
        'no owner or record',
      );

      const first = await sales.loyalty.entries({ ...byOwner, limit: 2 });

      expectMatch(first, {
        data: [{ amount: -5 }, { amount: 20 }],
        pageInfo: { hasNextPage: true },
        totalCount: 3,
      });

      const next = await sales.loyalty.entries({
        ...byOwner,
        limit: 2,
        cursor: first.pageInfo.endCursor ?? '',
      });

      expectMatch(next, {
        data: [{ amount: 10 }],
        pageInfo: { hasNextPage: false, hasPreviousPage: true },
      });
      expectMatch(
        (await sales.loyalty.entries({ targetType: 'order', targetId: 'B' })).data.map(
          (entry) => entry.amount,
        ),
        [-5, 20],
        'a record',
      );
      expectMatch(
        (await sales.loyalty.entries({ ...byOwner, kind: 'spend' })).data.map(
          (entry) => entry.amount,
        ),
        [-5],
        'a kind',
      );
    },
  },
];
