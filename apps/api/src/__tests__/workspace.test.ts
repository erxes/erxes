import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('finding a workspace for an employee app', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  beforeAll(async () => {
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '1',
      api: {
        url: 'https://hr.example.test/api',
        docs: [
          { audience: 'member', path: '/openapi/member.json' },
          { audience: 'employee', path: '/openapi/employee.json' },
        ],
      },
    });
    // Globex doesn't have it.
    await t.other().plugins.uninstall({ name: 'hr' });
  });

  it('names the organisation and the employee APIs of its plugins', async () => {
    await expect(t.client().auth.workspace({ subdomain: 'acme' })).resolves.toEqual({
      organization: { id: t.ids.org, name: 'Acme' },
      employeeApis: [{ plugin: 'hr', docs: 'https://hr.example.test/api/openapi/employee.json' }],
    });
    await expect(t.client().auth.workspace({ subdomain: ' Globex ' })).resolves.toEqual({
      organization: { id: t.ids.otherOrg, name: 'Globex' },
      employeeApis: [],
    });
  });

  it('finds none where the address names none', async () => {
    await expect(t.client().auth.workspace({ subdomain: 'nowhere' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    // Two organisations here, and the address names neither.
    await expect(t.client().auth.workspace({})).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
