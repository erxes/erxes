// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import {
  answers,
  BAT_ID,
  balance,
  callsTo,
  click,
  control,
  entry,
  field,
  masked,
  member,
  mount,
  page,
  program,
  refusal,
  reset,
  serve,
  setUp,
  shows,
  typeText,
} from './loyaltyHarness';

vi.mock('~/modules/auth/session', async () => {
  const harness = await import('./loyaltyHarness');

  return {
    useCan: () => (action: string) => harness.member.can(action),
    useSession: () => harness.SESSION,
  };
});

/** Tiers members and plugins set. */
const CLUB = program({
  name: 'Club points',
  tiers: [
    { key: 'silver', name: 'Silver', minPoints: null },
    { key: 'gold', name: 'Gold', minPoints: null },
  ],
});

/** Tiers that follow the points earned. */
const EARNED = program({
  id: 'program-earned-001',
  name: 'Earned tiers',
  tiers: [
    { key: 'bronze', name: 'Bronze', minPoints: 0 },
    { key: 'silver', name: 'Silver', minPoints: 500 },
  ],
});

const BAT_70 = balance({ balance: 70, earnedLifetime: 70, tier: 'silver' });

/** Bat's Points tab, holding 70 points and Silver in `programs`' first. */
const tab = async (text: string, programs = [CLUB]) => {
  const { PointsTab } = await import('../points/PointsTab');

  answers.set('GET /loyalty/programs', () => ({ data: programs }));
  answers.set('GET /loyalty/balance', () => ({
    data: programs.map((row) => ({ ...BAT_70, programId: row.id })),
  }));
  answers.set('GET /loyalty/entries', () => page([]));

  return mount(
    '/contacts',
    text,
    createElement(PointsTab, { ownerType: 'customer', ownerId: BAT_ID }),
  );
};

/** Opens the adjust sheet and fills it in. */
const adjust = async (direction: 'Give' | 'Take', points: string, reason: string) => {
  await click(control('Adjust points'));
  await shows('Adjust points in Club points');
  await masked();
  await click(control(direction));
  await typeText(field('Points'), points);
  await typeText(field('Reason'), reason);
  await click(control('Save'));
};

/** Opens the tier picker and picks `name`. */
const pickTier = async (name: string) => {
  await click(control('Silver'));
  await vi.waitFor(() => expect(control(name, '[cmdk-item]')).toBeDefined());
  await click(control(name, '[cmdk-item]'));
};

const written = (path: string) => callsTo('POST', path)[0]?.body;

beforeAll(() => setUp(import('../points/PointsTab')), 30_000);

afterEach(reset);

describe('changing points on the Points tab', { timeout: 20_000 }, () => {
  it('gives points with a reason, once per sheet, and says what it did', async () => {
    serve();
    answers.set('POST /loyalty/adjust', () => ({
      entry: entry({ kind: 'adjust', amount: 100, note: 'Apology' }),
      balance: { ...BAT_70, balance: 170 },
    }));
    await tab('Club points');

    await adjust('Give', '100', 'Apology');

    await shows('Gave 100 points');
    expect(written('/loyalty/adjust')).toMatchObject({
      programId: CLUB.id,
      ownerType: 'customer',
      ownerId: BAT_ID,
      points: 100,
      reason: 'Apology',
    });
    expect(written('/loyalty/adjust')).toHaveProperty('dedupeKey', expect.any(String));
  });

  it('says how many points can be taken when a take would go below zero', async () => {
    serve();
    answers.set('POST /loyalty/adjust', () =>
      refusal(409, 'INSUFFICIENT_POINTS', 'Not enough points', { available: 70 }),
    );
    await tab('Club points');

    await adjust('Take', '100', 'Returned goods');

    await shows('Only 70 points can be taken: taking never goes below zero.');
    expect(written('/loyalty/adjust')).toMatchObject({ points: -100 });
    // The sheet stays open on the field to fix.
    expect(control('Save')).toBeDefined();
  });

  it('says a programme archived since the page loaded takes no new points', async () => {
    serve();
    answers.set('POST /loyalty/adjust', () =>
      refusal(409, 'PROGRAM_ARCHIVED', 'The programme is archived'),
    );
    await tab('Club points');

    await adjust('Give', '5', 'Gift');

    await shows('This programme is archived: it takes no new points.');
    await shows('Could not adjust the points');
    // The tab reads the programmes and balances again, without the archived one.
    await vi.waitFor(() => expect(callsTo('GET', '/loyalty/programs')).toHaveLength(2));
    expect(callsTo('GET', '/loyalty/balance')).toHaveLength(2);
  });

  it('asks for whole points and a reason before it saves', async () => {
    serve();
    await tab('Club points');

    await adjust('Give', '', '');

    await shows('Enter whole points above 0.');
    await shows('Say why: the reason stays with the entry.');
    expect(callsTo('POST', '/loyalty/adjust')).toHaveLength(0);
  });

  it('sets the tier in a programme whose tiers members set', async () => {
    serve();
    answers.set('POST /loyalty/set-tier', () => ({ balance: { ...BAT_70, tier: 'gold' } }));
    await tab('Club points');

    await pickTier('Gold');

    await shows('Tier set');
    expect(written('/loyalty/set-tier')).toEqual({
      programId: CLUB.id,
      ownerType: 'customer',
      ownerId: BAT_ID,
      tier: 'gold',
    });
  });

  it('clears the tier', async () => {
    serve();
    answers.set('POST /loyalty/set-tier', () => ({ balance: { ...BAT_70, tier: null } }));
    await tab('Club points');

    await pickTier('No tier');

    await vi.waitFor(() => expect(written('/loyalty/set-tier')).toMatchObject({ tier: null }));
  });

  it('says when the programme’s tiers have come to follow the points earned', async () => {
    serve();
    answers.set('POST /loyalty/set-tier', () =>
      refusal(409, 'TIER_BY_THRESHOLD', 'Tiers follow thresholds'),
    );
    await tab('Club points');

    await pickTier('Gold');

    await shows('This programme’s tiers follow the points earned.');
    await shows('Could not set the tier');
    // The tab reads the programme again, whose tiers now follow points.
    await vi.waitFor(() => expect(callsTo('GET', '/loyalty/programs')).toHaveLength(2));
  });

  it('shows a tier that follows points as it is, with nothing to pick', async () => {
    serve();
    await tab('Earned tiers', [EARNED]);

    expect(document.body.textContent).toContain('Silver');
    expect(control('Silver')).toBeUndefined();
    expect(control('Adjust points')).toBeDefined();
  });

  it('lets a member without loyalty.adjust only look', async () => {
    serve();
    member.can = (action) => action === 'loyalty.view';
    await tab('Club points');

    expect(document.body.textContent).toContain('Silver');
    expect(control('Silver')).toBeUndefined();
    expect(control('Adjust points')).toBeUndefined();
  });
});
