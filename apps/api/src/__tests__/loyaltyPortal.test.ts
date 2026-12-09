import { describe, expect, it } from 'vite-plus/test';
import { useCustomers } from './customerAuth.fixture';
import { useTestDatabase } from './db';

describe('a customer’s loyalty points on the portal', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useCustomers();

  it('answers the signed-in customer’s points in each live programme, zeros where none', async () => {
    // The shop plugin earns points too.
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'Shop',
      version: '2',
      scopes: ['portals:write', 'notifications:write', 'loyalty:read', 'loyalty:write'],
    });

    const club = await t.owner().loyaltyPrograms.create({
      name: 'Club',
      pointValue: 100,
      plugins: ['hr'],
      expiryMonths: 12,
      tiers: [
        { key: 'silver', name: 'Silver', minPoints: 0 },
        { key: 'gold', name: 'Gold', minPoints: 100 },
      ],
    });

    const shop = await t.owner().loyaltyPrograms.create({ name: 'Shop', pointValue: 1 });
    const old = await t.owner().loyaltyPrograms.create({ name: 'Old', pointValue: 1 });

    await t.owner().loyaltyPrograms.archive({ id: old.id });

    const { me, customer } = await t.signedIn('points@example.com');

    await t.hr().loyalty.earn({
      programId: club.id,
      ownerType: 'customer',
      ownerId: customer.id,
      points: 120,
      dedupeKey: 'order:1:earn',
    });

    expect((await me.customerAccount.points({})).data).toMatchObject([
      {
        programId: club.id,
        programName: 'Club',
        pointValue: 100,
        balance: 120,
        tier: 'gold',
        tierName: 'Gold',
        nextExpiry: { points: 120 },
      },
      {
        programId: shop.id,
        programName: 'Shop',
        pointValue: 1,
        balance: 0,
        tier: null,
        tierName: null,
        nextExpiry: null,
      },
    ]);

    // The same address in the other organisation is another customer, with its programmes.
    const globex = await t.signedIn('points@example.com', 'globex');

    expect((await globex.me.customerAccount.points({})).data).toEqual([]);

    // Only a signed-in customer reads them.
    await expect(t.app().api.customerAccount.points({})).rejects.toMatchObject({ status: 401 });
    await expect(t.owner().customerAccount.points({})).rejects.toMatchObject({ status: 401 });
  });
});
