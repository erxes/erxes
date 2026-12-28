import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe("records a plugin keeps for team members (the manifest's memberRecords)", () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const register = async (permission: string) =>
    t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      api: { url: 'https://hr.example.com/api' },
      permissions: [{ action: 'hr.employee.manage', label: 'Add people' }],
      memberRecords: { label: 'People', permission },
    });

  it('tells web where new members may also go', async () => {
    await register('hr.employee.manage');

    const { data } = await t.member().plugins.list({});

    expect(data.find((plugin) => plugin.name === 'hr')?.manifest?.memberRecords).toEqual({
      label: 'People',
      permission: 'hr.employee.manage',
    });
  });

  it('takes only a permission the plugin declares', async () => {
    await expect(register('hr.pay.view')).rejects.toMatchObject({ code: 'UNKNOWN_PERMISSION' });
  });
});
