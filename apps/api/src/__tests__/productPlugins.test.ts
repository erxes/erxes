import { describe, expect, it, onTestFinished } from 'vite-plus/test';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe("a product's plugins", { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** The `tms` plugin, signed in to the organisation. */
  const tms = async () => {
    const secret = await rotatePluginSecret('tms');

    const { access_token } = await t.client().plugins.token({
      grant_type: 'client_credentials',
      client_id: 'tms',
      client_secret: secret,
      org: t.ids.org,
    });

    return t.client(access_token);
  };

  it('lets a member add a plugin but only the plugin stop using the product', async () => {
    const owner = t.owner();
    const plugin = await tms();
    const delivery = await t.hr().products.create({ kind: 'service', name: 'Express delivery' });

    expect(
      (await owner.products.update({ id: delivery.id, plugins: ['hr', 'tms'] })).plugins,
    ).toEqual(['hr', 'tms']);

    // Taking an installed plugin off is refused: its records may name the product.
    await expect(owner.products.update({ id: delivery.id, plugins: ['hr'] })).rejects.toMatchObject(
      { status: 409, code: 'PLUGIN_USES_PRODUCT', data: { plugins: ['tms'] } },
    );
    await expect(owner.products.update({ id: delivery.id, plugins: [] })).rejects.toMatchObject({
      data: { plugins: ['hr', 'tms'] },
    });
    // Changing other fields leaves the list alone.
    expect(
      (await owner.products.update({ id: delivery.id, name: 'Same-day delivery' })).plugins,
    ).toEqual(['hr', 'tms']);

    // The plugin itself stops using it.
    await plugin.products.use({ ids: [delivery.id], used: false });
    expect((await owner.products.get({ id: delivery.id })).plugins).toEqual(['hr']);

    // Once a plugin is uninstalled, a member may take its name off.
    await owner.plugins.uninstall({ name: 'hr' });
    onTestFinished(async () => {
      await owner.plugins.install({ name: 'hr' });
    });
    expect((await owner.products.update({ id: delivery.id, plugins: [] })).plugins).toEqual([]);
  });
});
