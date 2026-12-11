// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  answer,
  button,
  callsTo,
  cards,
  checked,
  click,
  CORE_GOALS,
  heading,
  landed,
  pick,
  remember,
  render,
  reset,
  settle,
  setUp,
  state,
  toProfile,
  unmount,
} from './onboardingHarness';
import { install, installBroken, installSlow, uninstallAll } from './onboardingPlugins';
import { stubbed } from './sessionStub';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

vi.mock(
  '@module-federation/enhanced/runtime',
  async () => (await import('./onboardingPlugins')).federationModule,
);

beforeAll(setUp);

beforeEach(() => {
  reset();
  uninstallAll();
  stubbed.role = 'member';
  stubbed.permissions = [];
});

afterEach(() => {
  stubbed.role = 'owner';
  stubbed.permissions = [];
  unmount();
});

const ROLE = 'What is your role?';
const BUSINESS = 'What kind of business is Acme?';
const GOAL = 'What do you want to do first?';
const UPDATES = 'Where should updates reach you?';

const CORE_ROLES = [
  'Sales: Leads',
  'Support: Customer questions',
  'Marketing: Campaigns and audiences',
  'Operations: Catalog and workflows',
  'Management: Team and reports',
  'Other',
];

const toWho = async (title = ROLE) => {
  await render();
  await toProfile();
  await click('Continue');
  await vi.waitFor(() => expect(heading()).toBe(title));
};

const reload = async () => {
  unmount();
  await render();
};

const onQuestion = (title: string) => vi.waitFor(() => expect(heading()).toBe(title));

const quietly = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

describe('the role question with only core', () => {
  it('offers core’s roles with what core really has', async () => {
    await toWho();

    expect(cards()).toEqual(CORE_ROLES);
  });

  it('offers the same when the plugins can’t be listed', async () => {
    quietly();
    state.failing.add('/core/v1/plugins');
    await toWho();

    expect(cards()).toEqual(CORE_ROLES);

    await answer('Sales');
    await onQuestion(GOAL);
    expect(cards()).toEqual(CORE_GOALS);
  });

  it('lists the plugins again on Try again, keeping core’s roles meanwhile', async () => {
    quietly();
    install('frontline', {});
    stubbed.permissions = ['frontline.inbox.view'];
    state.failing.add('/core/v1/plugins');
    await toWho();
    expect(cards()).toEqual(CORE_ROLES);

    state.failing.clear();
    await click('Try again');

    await vi.waitFor(() => expect(cards().slice(0, 2)).toEqual(['Frontline', 'Sales: Leads']));
    expect(button('Try again')).toBeUndefined();
  });

  it('leaves out a plugin whose UI doesn’t load', async () => {
    quietly();
    installBroken('sales');
    stubbed.permissions = ['sales.deals.view'];
    await toWho();

    expect(cards()).toEqual(CORE_ROLES);
  });
});

describe('the role question with plugins', () => {
  beforeEach(() => {
    install('sales', {});
    install('frontline', {});
  });

  it('puts the member’s plugins first, each name once', async () => {
    stubbed.permissions = ['sales.deals.view', 'frontline.inbox.view'];
    await toWho();

    expect(cards()).toEqual([
      'Sales',
      'Frontline',
      'Support: Customer questions',
      'Marketing: Campaigns and audiences',
      'Operations: Catalog and workflows',
      'Management: Team and reports',
      'Other',
    ]);
  });

  it('saves the plugin picked as the role and suggests its app as the first goal', async () => {
    stubbed.permissions = ['sales.deals.view', 'frontline.inbox.view'];
    await toWho();
    await answer('Frontline');

    await onQuestion(GOAL);
    expect(callsTo('/assistant/memories')).toEqual([
      { key: 'member_profile', content: 'Frontline' },
    ]);
    expect(cards()).toEqual([
      'Frontline',
      'Import customers: From Excel or CSV',
      'Track leads: From first contact to sale',
      'Add products: Names, prices, categories',
      'Message customers: Email or SMS to many',
      'Look around first: Set up later',
    ]);
    expect(checked('Frontline')).toBe(true);

    await click('Continue');
    await onQuestion(UPDATES);
    await click('Enter workspace');
    await vi.waitFor(() => expect(landed()).toBe('/frontline'));
  });

  it('keeps the goal the member chose over their plugin’s', async () => {
    stubbed.permissions = ['frontline.inbox.view'];
    await toWho();
    await answer('Frontline');
    await onQuestion(GOAL);
    await answer('Look around first');
    await onQuestion(UPDATES);

    await click('Back');

    await onQuestion(GOAL);
    expect(checked('Look around first')).toBe(true);
    expect(checked('Frontline')).toBe(false);

    await click('Continue');
    await onQuestion(UPDATES);
    await reload();
    await onQuestion(UPDATES);
    await click('Back');

    await onQuestion(GOAL);
    expect(checked('Look around first')).toBe(true);
    expect(checked('Frontline')).toBe(false);
  });

  it('keeps a pick with the longest plugin and card names over a reload', async () => {
    const name = 'p'.repeat(57);

    install(name, { onboarding: { roles: [{ key: 'k'.repeat(40), label: 'Front desk' }] } });
    stubbed.permissions = [`${name}.rooms.view`];
    await toWho();
    await pick('Front desk');
    await vi.waitFor(() => expect(checked('Front desk')).toBe(true));
    await reload();

    await onQuestion(ROLE);
    expect(checked('Front desk')).toBe(true);
  });

  it('leaves out a plugin the member has no permission in', async () => {
    stubbed.permissions = ['frontline.inbox.view', 'salesforce.leads.view'];
    await toWho();

    expect(cards().slice(0, 2)).toEqual(['Frontline', 'Sales: Leads']);
  });

  it('never offers more than six and Other', async () => {
    stubbed.permissions = [
      'sales.x',
      'frontline.x',
      'hr.x',
      'loans.x',
      'tasks.x',
      'posts.x',
      'pos.x',
    ];

    for (const name of ['hr', 'loans', 'tasks', 'posts', 'pos']) install(name, {});

    await toWho();

    expect(cards()).toEqual(['Sales', 'Frontline', 'Hr', 'Loans', 'Tasks', 'Posts', 'Other']);
  });

  it('shows the roles a plugin declares instead of its app, at most two', async () => {
    install('hotel', {
      onboarding: {
        roles: [
          { key: 'front-desk', label: 'Front desk', hint: 'Guests and rooms' },
          { key: 'housekeeping', label: 'Housekeeping' },
          { key: 'kitchen', label: 'Kitchen' },
        ],
      },
    });
    stubbed.permissions = ['hotel.rooms.view'];
    await toWho();

    expect(cards().slice(0, 3)).toEqual([
      'Front desk: Guests and rooms',
      'Housekeeping',
      'Sales: Leads',
    ]);

    await answer('Housekeeping');
    await onQuestion(GOAL);
    expect(checked('Hotel')).toBe(true);
  });
});

describe('the business question with plugins', () => {
  beforeEach(() => {
    stubbed.role = 'owner';
  });

  it('puts a plugin’s declared business first and saves it', async () => {
    install('sales', {});
    install('hotel', {
      onboarding: { businessKinds: [{ key: 'hotel', label: 'Hotel', hint: 'Rooms and guests' }] },
    });
    stubbed.permissions = ['sales.deals.view', 'hotel.rooms.view'];
    await toWho(BUSINESS);

    expect(cards()).toEqual([
      'Hotel: Rooms and guests',
      'Store: Retail shop, branches',
      'Services: Clinic, salon, training, agency',
      'Café or restaurant: Food, coffee, delivery',
      'Online shop: Web, Facebook, Instagram',
      'B2B: Sells to companies',
      'Other',
    ]);

    await answer('Hotel');
    await onQuestion(GOAL);
    expect(callsTo('/assistant/memories')).toEqual([{ key: 'business_profile', content: 'Hotel' }]);
    expect(checked('Hotel')).toBe(true);
  });

  it('drops cards that are malformed and keeps the rest', async () => {
    quietly();
    install('broken', { onboarding: 'roles' });
    install('hotel', {
      onboarding: {
        roles: 'front-desk',
        businessKinds: [
          null,
          { key: '', label: 'No key' },
          { key: 'no-label', label: ' ' },
          { key: 'bad-icon', label: 'Bad icon', icon: {} },
          { key: 'bad-hint', label: 'Bad hint', hint: 4 },
          { key: 'hotel', label: 'Hotel' },
        ],
      },
    });
    await toWho(BUSINESS);

    expect(cards().slice(0, 2)).toEqual(['Hotel', 'Store: Retail shop, branches']);
  });
});

describe('while a plugin is still loading', () => {
  it('waits on the role question, then draws every card at once', async () => {
    const arrive = installSlow('frontline');

    stubbed.permissions = ['frontline.inbox.view'];
    await render();
    await toProfile();
    await click('Continue');
    await vi.waitFor(() => expect(callsTo('/users/u1')).toHaveLength(1));
    await settle();
    expect(cards()).toEqual([]);

    await arrive();

    await onQuestion(ROLE);
    expect(cards().slice(0, 2)).toEqual(['Frontline', 'Sales: Leads']);
  });

  it('waits on the goal question, then draws every card at once', async () => {
    const arrive = installSlow('frontline', {
      onboarding: { goals: [{ key: 'reply', label: 'Answer customers' }] },
    });

    stubbed.permissions = ['frontline.inbox.view'];
    remember('o1:u1', 'goal');
    await render();
    await settle();
    expect(cards()).toEqual([]);

    await arrive();

    await onQuestion(GOAL);
    expect(cards()[0]).toBe('Answer customers');
  });
});
