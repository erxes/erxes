import { beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const load = async () => import('../pluginConfig');

// Each test loads the module afresh, so what it builds on load is each test's.
beforeAll(load);

beforeEach(() => {
  vi.resetModules();
});

const parse = async (value: unknown) => (await load()).parsePluginConfig('tyrell_ui', value);

const slot = () => null;

const tab = { value: 'orders', label: 'Orders', icon: slot, component: slot };

const service = {
  contentType: 'tyrell:service',
  title: 'Service',
  icon: slot,
  detailPath: (id: string) => `/tyrell/services/${id}`,
  Title: slot,
  Detail: slot,
  tabs: [
    tab,
    { ...tab, value: 'notes', after: 'activity', expandedOnly: false },
    { ...tab, value: 'description', after: 'detail', expandedOnly: true },
  ],
};

const room = {
  ...service,
  contentType: 'tyrell:room',
  title: 'Room',
  detailPath: (id: string) => `/tyrell/rooms/${id}`,
  activity: 'tyrell:room',
  contacts: (id: string) => ({ queryKey: ['room-contacts', id] }),
  dataFields: {
    type: 'tyrell.room',
    values: async () => ({}),
    save: async () => undefined,
    limits: [{ key: 'room_type', label: 'Room types', options: { queryKey: ['room-types'] } }],
    appliesTo: () => ({}),
  },
};

const FULL = {
  name: 'tyrell',
  path: 'tyrell',
  icon: slot,
  modules: [{ name: 'tyrell', path: 'tyrell', icon: slot }],
  checkAccess: async () => true,
  recordSections: [
    { contentType: 'core:customer', title: 'Visits', icon: slot, component: slot },
    { contentType: 'core:company', title: 'Orders', icon: slot, component: slot },
  ],
  recordTypes: [service, room],
  relationTabs: [
    { name: 'visits', title: 'Visits', icon: slot, hosts: ['core:customer'], component: slot },
  ],
  recordExtensions: [
    { name: 'first', title: 'First', icon: slot, hosts: ['host:record'], Detail: slot, New: slot },
    {
      name: 'second',
      title: 'Second',
      icon: slot,
      hosts: ['host:record', 'other:record'],
      New: slot,
    },
  ],
  settings: [{ path: '/tyrell/settings', label: 'Rates', icon: slot }],
  integrations: [
    {
      key: 'channel-one',
      icon: slot,
      tabs: [{ value: 'overview', label: 'Overview', component: slot }],
    },
  ],
  dashboardWidgets: [
    {
      name: 'occupancy',
      title: 'Occupancy',
      description: 'Rooms taken tonight',
      icon: slot,
      preview: 'bar',
      size: { w: 2, h: 3 },
      component: slot,
    },
  ],
  reports: [{ name: 'occupancy', title: 'Occupancy', icon: slot, component: slot }],
  floatingWidget: slot,
};

/** The config with `key`'s list as given, logging each entry it leaves out. */
const parseList = async (key: string, list: unknown[]) => {
  using errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  const parsed = await parse({ name: 'tyrell', path: 'tyrell', [key]: list });

  return { parsed, logged: errors.mock.calls.length };
};

const parseRecords = async (recordTypes: unknown[]) =>
  (await parseList('recordTypes', recordTypes)).parsed?.recordTypes;

it('keeps every well-formed part of a plugin’s config', async () => {
  expect(await parse(FULL)).toEqual(FULL);
});

it('preserves each tab’s visibility and placement', async () => {
  expect(await parseRecords([service])).toEqual([service]);
});

it.each([
  ['a non-boolean visibility flag', { expandedOnly: 'false' }],
  ['an unknown placement', { after: 'notes' }],
  ['an empty value', { value: '' }],
  ['an empty label', { label: '' }],
  ['a missing icon', { icon: null }],
  ['a string in place of a component', { component: 'orders' }],
])('skips only the record whose tab has %s', async (_case, invalidFields) => {
  const invalid = {
    ...service,
    contentType: 'tyrell:invalid',
    tabs: [{ ...tab, ...invalidFields }],
  };

  const { parsed, logged } = await parseList('recordTypes', [invalid, service]);

  expect(parsed?.recordTypes).toEqual([service]);
  expect(logged).toBe(1);
});

describe('a plugin’s record types', () => {
  it.each([
    ['a type with a second colon', { contentType: 'tyrell:room:extra' }],
    ['another plugin’s type', { contentType: 'xy:room' }],
    ['a page outside the plugin', { detailPath: (id: string) => `/xy/rooms/${id}` }],
    ['a page that is no address', { detailPath: () => 42 }],
    ['contacts that are no function', { contacts: 'room-contacts' }],
    ['an empty activity type', { activity: '' }],
    ['fields of another plugin', { dataFields: { ...room.dataFields, type: 'xy.room' } }],
    ['limits without appliesTo', { dataFields: { ...room.dataFields, appliesTo: undefined } }],
    [
      'a limit key that is not snake case',
      {
        dataFields: {
          ...room.dataFields,
          limits: [{ ...room.dataFields.limits[0], key: 'room type' }],
        },
      },
    ],
    [
      'a limit key that starts with a capital',
      {
        dataFields: {
          ...room.dataFields,
          limits: [{ ...room.dataFields.limits[0], key: 'Room' }],
        },
      },
    ],
    [
      'limit options that are missing',
      {
        dataFields: {
          ...room.dataFields,
          limits: [{ ...room.dataFields.limits[0], options: null }],
        },
      },
    ],
    [
      'limit options that are text',
      {
        dataFields: {
          ...room.dataFields,
          limits: [{ ...room.dataFields.limits[0], options: 'room-types' }],
        },
      },
    ],
  ])('leaves out %s', async (_case, fields) => {
    expect(await parseRecords([{ ...room, ...fields }, service])).toEqual([service]);
  });
});

describe('the other lists a plugin adds', () => {
  it.each([
    [
      'recordSections',
      { contentType: 'core:item', title: 'Items', icon: slot, component: slot },
      { contentType: 'core:customer', title: 'Visits', icon: slot, component: slot },
    ],
    [
      'recordExtensions',
      { name: 'first', title: 'First', icon: slot, hosts: ['host:record'] },
      { name: 'second', title: 'Second', icon: slot, hosts: ['host:record'], Detail: slot },
    ],
    [
      'recordExtensions',
      { name: 'first', title: 'First', icon: slot, hosts: ['core:customer'], Detail: slot },
      { name: 'second', title: 'Second', icon: slot, hosts: ['host:record'], New: slot },
    ],
    [
      'recordExtensions',
      { name: 'first', title: 'First', icon: slot, hosts: [], Detail: slot },
      { name: 'second', title: 'Second', icon: slot, hosts: ['other:record'], Detail: slot },
    ],
    [
      'recordExtensions',
      { name: 'first', title: 'First', icon: slot, hosts: ['host:record'], Card: 'First' },
      { name: 'second', title: 'Second', icon: slot, hosts: ['host:record'], Card: slot },
    ],
    [
      'settings',
      { path: '/tyrellrates', label: 'Rates', icon: slot },
      { path: '/tyrell/rates', label: 'Rates', icon: slot },
    ],
    [
      'integrations',
      { key: 'channel-one', icon: slot, tabs: [] },
      {
        key: 'channel-two',
        icon: slot,
        tabs: [{ value: 'overview', label: 'Overview', component: slot }],
      },
    ],
    [
      'dashboardWidgets',
      { name: 'occupancy', title: 'Occupancy', icon: slot, size: { w: 0, h: 1 }, component: slot },
      { name: 'arrivals', title: 'Arrivals', icon: slot, component: slot },
    ],
    [
      'reports',
      { name: 'Daily Revenue', title: 'Daily revenue', icon: slot, component: slot },
      {
        name: 'daily-revenue',
        title: 'Daily revenue',
        icon: slot,
        permission: 'pms.reports.view',
        component: slot,
      },
    ],
  ])('leaves a broken entry out of %s and keeps the rest', async (key, broken, valid) => {
    const { parsed, logged } = await parseList(key, [broken, valid]);

    expect(parsed).toMatchObject({ [key]: [valid] });
    expect(logged).toBe(1);
  });

  it('reads a list that is not one as empty', async () => {
    using errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(
      await parse({ name: 'tyrell', path: 'tyrell', recordSections: { title: 'Visits' } }),
    ).toMatchObject({ recordSections: [] });
    expect(errors).toHaveBeenCalledOnce();
  });

  it('drops a floating widget that is not a component', async () => {
    using errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(
      (await parse({ name: 'tyrell', path: 'tyrell', floatingWidget: 'chat' }))?.floatingWidget,
    ).toBe(undefined);
    expect(errors).toHaveBeenCalledOnce();
  });
});

describe('where a plugin mounts', () => {
  it('reads the path however its slashes are written', async () => {
    const { pluginBasePath } = await load();

    expect(pluginBasePath('//site/tyrell//')).toBe('/site/tyrell');
    expect(pluginBasePath('site/tyrell')).toBe('/site/tyrell');
  });

  it('keeps settings pages under that path', async () => {
    const page = { path: '/site/tyrell/rates', label: 'Rates', icon: slot };

    expect(
      (await parse({ name: 'tyrell', path: '//site/tyrell//', settings: [page] }))?.settings,
    ).toEqual([page]);
  });

  it('mounts each of its apps at its own path, and keeps their pages', async () => {
    const { pluginApps } = await load();

    const apps = [
      { name: 'rooms', path: 'rooms', icon: slot },
      { name: 'visits', path: 'stays', icon: slot },
    ];

    const stay = {
      ...service,
      contentType: 'tyrell:stay',
      detailPath: (id: string) => `/stays/${id}`,
    };

    const rates = { path: '/rooms/rates', label: 'Rates', icon: slot };

    const parsed = await parse({
      name: 'tyrell',
      path: 'tyrell',
      modules: apps,
      recordTypes: [stay],
      settings: [rates],
    });

    expect(parsed && pluginApps(parsed)).toEqual(apps);
    expect(parsed).toMatchObject({ recordTypes: [stay], settings: [rates] });
  });

  it('mounts a plugin without apps as one, at its path', async () => {
    const { pluginApps } = await load();

    expect(pluginApps({ name: 'tyrell', path: 'tyrell', icon: slot })).toEqual([
      { name: 'tyrell', path: 'tyrell', icon: slot },
    ]);
  });

  it('leaves out a page under none of its apps, even under its own path', async () => {
    using errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(
      (
        await parse({
          name: 'tyrell',
          path: 'tyrell',
          modules: [{ name: 'rooms', path: 'rooms' }],
          settings: [{ path: '/tyrell/rates', label: 'Rates', icon: slot }],
        })
      )?.settings,
    ).toEqual([]);
    expect(errors).toHaveBeenCalledOnce();
  });

  it.each([
    ['no name', { path: 'tyrell' }],
    ['no path', { name: 'tyrell' }],
    ['an access check that is no function', { name: 'tyrell', path: 'tyrell', checkAccess: true }],
  ])('loads no config with %s', async (_case, config) => {
    expect(await parse(config)).toBeNull();
  });
});
