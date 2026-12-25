import { DataOutputRequest, type PluginManifest } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import type { z } from 'zod';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

type Outputs = z.input<typeof PluginManifest>['dataOutputs'];

const OVERTIME = {
  key: 'overtimeHours',
  label: 'Overtime hours',
  unit: 'count' as const,
  permission: 'hr.time.view',
  fields: [{ key: 'team', label: 'Team', type: 'plugin_record' as const, recordType: 'team' }],
};

const asks = (from: string, to: string) => DataOutputRequest.safeParse({ from, to }).success;

describe("numbers a plugin gives other plugins (the manifest's dataOutputs)", () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const register = async (dataOutputs: Outputs) =>
    t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      api: { url: 'https://hr.example.com/api' },
      permissions: [{ action: 'hr.time.view', label: 'See time' }],
      dataOutputs,
    });

  it('lists them to members, with the inputs to ask for', async () => {
    await register([OVERTIME]);

    const { data } = await t.member().plugins.list({});

    expect(data.find((plugin) => plugin.name === 'hr')?.manifest?.dataOutputs).toMatchObject([
      OVERTIME,
    ]);
  });

  it('takes only its own permissions, inputs any UI can draw, and each key once', async () => {
    await expect(register([{ ...OVERTIME, permission: 'hr.pay.view' }])).rejects.toMatchObject({
      code: 'UNKNOWN_PERMISSION',
    });

    for (const outputs of [
      [OVERTIME, OVERTIME],
      [{ ...OVERTIME, key: 'overtime-hours' }],
      [{ ...OVERTIME, fields: [{ key: 'body', label: 'Body', type: 'json' as const }] }],
    ]) {
      await expect(register(outputs)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    }
  });

  it('asks for whole days in order, a year of them at most', () => {
    expect(asks('2026-12-01', '2026-12-31')).toBe(true);
    expect(asks('2026-12-01', '2026-12-01')).toBe(true);
    expect(asks('2028-01-01', '2028-12-31')).toBe(true);
    expect(asks('2026-12-31', '2026-12-01')).toBe(false);
    expect(asks('2026-01-01', '2027-01-02')).toBe(false);
    expect(asks('2026-12-01', '2026-12-32')).toBe(false);
  });
});
