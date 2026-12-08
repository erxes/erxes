import { club, expectError, expectMatch, type LoyaltyScenario } from '../scenarioKit';

// Programmes: who sets them up and sees them, and the rules their tiers keep.

const invalid = { code: 'INVALID_INPUT', status: 400 };

export const programScenarios: LoyaltyScenario[] = [
  {
    name: 'a member adds, changes and archives programmes; a plugin lists the ones that name it',
    run: async (driver) => {
      const [first, second] = driver.plugins;
      const { program, member, sales, other } = await club(driver, { expiryMonths: 12 });

      expectMatch(program, {
        name: 'Club',
        pointValue: 100,
        plugins: [first],
        expiryMonths: 12,
        tiers: [],
        tierWindowMonths: null,
        archivedAt: null,
      });

      const shop = await member.loyaltyPrograms.create({
        name: 'Shop',
        pointValue: 1,
        plugins: [second],
      });

      expectMatch((await sales.loyaltyPrograms.list({})).data, [{ id: program.id }], 'first');
      expectMatch((await other.loyaltyPrograms.list({})).data, [{ id: shop.id }], 'second');

      const renamed = await member.loyaltyPrograms.update({
        id: program.id,
        name: 'Gold club',
        expiryMonths: null,
      });

      expectMatch(renamed, { id: program.id, name: 'Gold club', expiryMonths: null });

      const archived = await member.loyaltyPrograms.archive({ id: shop.id });

      expectMatch(archived.archivedAt === null, false, 'archivedAt');
      expectMatch(await member.loyaltyPrograms.archive({ id: shop.id }), archived, 'again');
      expectMatch((await member.loyaltyPrograms.list({})).data, [{ id: program.id }], 'live');
      expectMatch(
        (await member.loyaltyPrograms.list({ includeArchived: true })).data,
        [{ id: program.id }, { id: shop.id }],
        'with archived',
      );
    },
  },
  {
    name: 'tier keys are unique, thresholds are on every tier or none and rise, a window needs them',
    run: async (driver) => {
      const { member } = await club(driver);

      const create = (fields: Parameters<typeof member.loyaltyPrograms.create>[0]['tiers']) =>
        member.loyaltyPrograms.create({ name: 'Tiers', pointValue: 1, tiers: fields });

      await expectError(
        create([
          { key: 'gold', name: 'Gold' },
          { key: 'gold', name: 'Gold again' },
        ]),
        invalid,
        'repeated key',
      );
      await expectError(
        create([
          { key: 'silver', name: 'Silver', minPoints: 100 },
          { key: 'gold', name: 'Gold' },
        ]),
        invalid,
        'thresholds on some',
      );
      await expectError(
        create([
          { key: 'silver', name: 'Silver', minPoints: 500 },
          { key: 'gold', name: 'Gold', minPoints: 100 },
        ]),
        invalid,
        'thresholds falling',
      );
      await expectError(
        member.loyaltyPrograms.create({ name: 'Window', pointValue: 1, tierWindowMonths: 12 }),
        invalid,
        'window without thresholds',
      );

      const manual = await member.loyaltyPrograms.create({
        name: 'Manual',
        pointValue: 1,
        tiers: [{ key: 'vip', name: 'VIP' }],
      });

      await expectError(
        member.loyaltyPrograms.update({ id: manual.id, tierWindowMonths: 6 }),
        invalid,
        'window added to tiers set by hand',
      );
      await expectError(
        member.loyaltyPrograms.update({ id: 'no-such-programme', name: 'X' }),
        { code: 'NOT_FOUND', status: 404 },
        'unknown programme',
      );
    },
  },
  {
    name: 'members manage programmes and adjust; plugins earn, spend and reverse',
    run: async (driver) => {
      const { program, owner, member, sales } = await club(driver);

      await expectError(
        sales.loyaltyPrograms.create({ name: 'Mine', pointValue: 1 }),
        { code: 'MEMBERS_ONLY', status: 403 },
        'plugin creates',
      );
      await expectError(
        sales.loyaltyPrograms.archive({ id: program.id }),
        { code: 'MEMBERS_ONLY', status: 403 },
        'plugin archives',
      );
      await expectError(
        sales.loyalty.adjust({ ...owner, points: 10, reason: 'Gift' }),
        { code: 'MEMBERS_ONLY', status: 403 },
        'plugin adjusts',
      );
      await expectError(
        member.loyalty.earn({ ...owner, points: 10, dedupeKey: 'm1' }),
        { code: 'PLUGIN_ONLY', status: 403 },
        'member earns',
      );
      await expectError(
        member.loyalty.spend({ ...owner, points: 10, dedupeKey: 'm2' }),
        { code: 'PLUGIN_ONLY', status: 403 },
        'member spends',
      );
      await expectError(
        member.loyalty.reverse({ reverses: 'm1', dedupeKey: 'm3' }),
        { code: 'PLUGIN_ONLY', status: 403 },
        'member reverses',
      );
    },
  },
];
