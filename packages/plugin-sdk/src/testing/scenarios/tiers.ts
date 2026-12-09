import { balanceIn, club, expectError, expectMatch, type LoyaltyScenario } from '../scenarioKit';

// Tiers: thresholds on points earned (all time or a window), or set by members and plugins.

const ladder = [
  { key: 'bronze', name: 'Bronze', minPoints: 0 },
  { key: 'silver', name: 'Silver', minPoints: 100 },
  { key: 'gold', name: 'Gold', minPoints: 300 },
];

export const tierScenarios: LoyaltyScenario[] = [
  {
    name: 'threshold tiers follow points earned, up and down; spends and adjustments don’t move them',
    run: async (driver) => {
      const { owner, sales, member } = await club(driver, { tiers: ladder });

      expectMatch(await balanceIn(sales, owner), {
        balance: 0,
        tier: 'bronze',
        lastActivityAt: null,
      });
      expectMatch(
        (await sales.loyalty.earn({ ...owner, points: 150, dedupeKey: 'e1' })).balance.tier,
        'silver',
      );

      const gold = await sales.loyalty.earn({ ...owner, points: 200, dedupeKey: 'e2' });

      expectMatch(gold.balance, { earnedLifetime: 350, tier: 'gold' });
      expectMatch(
        (await sales.loyalty.spend({ ...owner, points: 300, dedupeKey: 's1' })).balance.tier,
        'gold',
        'after a spend',
      );
      expectMatch(
        (await member.loyalty.adjust({ ...owner, points: 1000, reason: 'Gift' })).balance,
        { earnedLifetime: 350, tier: 'gold' },
        'after an adjustment',
      );

      const down = await sales.loyalty.reverse({ reverses: 'e2', dedupeKey: 'r1', points: 100 });

      expectMatch(down.balance, { earnedLifetime: 250, tier: 'silver' });

      const changes = (await driver.changed()).filter(
        (change) => change.programId === owner.programId,
      );

      expectMatch(
        changes.map((change) => [change.previousTier, change.tier, change.entry?.kind ?? null]),
        [
          ['bronze', 'silver', 'earn'],
          ['silver', 'gold', 'earn'],
          ['gold', 'gold', 'spend'],
          ['gold', 'gold', 'adjust'],
          ['gold', 'silver', 'reverse'],
        ],
        'changes',
      );
    },
  },
  {
    name: 'setTier sets the tier where no thresholds do; a threshold programme refuses it',
    run: async (driver) => {
      const { owner, sales, member } = await club(driver, {
        tiers: [
          { key: 'regular', name: 'Regular' },
          { key: 'vip', name: 'VIP' },
        ],
      });

      expectMatch((await sales.loyalty.setTier({ ...owner, tier: 'vip' })).balance.tier, 'vip');
      expectMatch(
        (await member.loyalty.setTier({ ...owner, tier: null })).balance,
        { tier: null, balance: 0 },
        'cleared',
      );
      await expectError(
        sales.loyalty.setTier({ ...owner, tier: 'platinum' }),
        { code: 'INVALID_INPUT', status: 400 },
        'unknown tier',
      );

      const changes = (await driver.changed()).filter(
        (change) => change.programId === owner.programId,
      );

      expectMatch(
        changes.map((change) => [change.previousTier, change.tier, change.entry]),
        [
          [null, 'vip', null],
          ['vip', null, null],
        ],
        'changes',
      );

      const thresholds = await member.loyaltyPrograms.create({
        name: 'Thresholds',
        pointValue: 1,
        plugins: [driver.plugins[0]],
        tiers: ladder,
      });

      await expectError(
        sales.loyalty.setTier({ ...owner, programId: thresholds.id, tier: 'gold' }),
        { code: 'TIER_BY_THRESHOLD', status: 409 },
        'thresholds',
      );
    },
  },
  {
    name: 'a tier window counts the last months’ earnings; the daily job lowers tiers as they fall off',
    run: async (driver) => {
      const { owner, sales } = await club(driver, { tiers: ladder, tierWindowMonths: 6 });

      await sales.loyalty.earn({ ...owner, points: 300, dedupeKey: 'e1' });
      await driver.advance({ months: 4 });
      await sales.loyalty.earn({ ...owner, points: 120, dedupeKey: 'e2' });
      expectMatch((await balanceIn(sales, owner)).tier, 'gold', 'both count');
      // A run with nothing out of the window yet changes nothing, and misses nothing later.
      await driver.daily();
      expectMatch((await balanceIn(sales, owner)).tier, 'gold', 'none fell off');
      await driver.advance({ months: 2, days: 1 });
      await driver.daily();
      expectMatch(
        await balanceIn(sales, owner),
        { tier: 'silver', earnedLifetime: 420 },
        'first fell off',
      );
      await driver.advance({ months: 4 });
      await driver.daily();
      expectMatch((await balanceIn(sales, owner)).tier, 'bronze', 'both fell off');
    },
  },
  {
    name: 'new thresholds recheck every owner’s tier',
    run: async (driver) => {
      const { owner, sales, member, program } = await club(driver, { tiers: ladder });

      await sales.loyalty.earn({ ...owner, points: 150, dedupeKey: 'e1' });
      await member.loyaltyPrograms.update({
        id: program.id,
        tiers: [
          { key: 'silver', name: 'Silver', minPoints: 200 },
          { key: 'gold', name: 'Gold', minPoints: 400 },
        ],
      });
      expectMatch((await balanceIn(sales, owner)).tier, null, 'below the new silver');

      const [last] = (await driver.changed()).slice(-1);

      expectMatch(last, {
        ownerId: owner.ownerId,
        previousTier: 'silver',
        tier: null,
        entry: null,
      });
    },
  },
];
