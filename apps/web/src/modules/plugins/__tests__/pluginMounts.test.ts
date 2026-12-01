import { beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const load = async () => import('../pluginConfig');

// Each test loads the module afresh, so what it builds on load is each test's.
beforeAll(load);

beforeEach(() => {
  vi.resetModules();
});

const parse = async (value: unknown) => (await load()).parsePluginConfig('tyrell_ui', value);

const slot = () => null;

const service = {
  contentType: 'tyrell:service',
  title: 'Service',
  icon: slot,
  detailPath: (id: string) => `/tyrell/services/${id}`,
  Title: slot,
  Detail: slot,
};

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
