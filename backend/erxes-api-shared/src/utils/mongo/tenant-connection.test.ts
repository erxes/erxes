import mongoose from 'mongoose';
import {
  getTenantConnection,
  MAX_TENANT_CONNECTIONS,
} from './tenant-connection';

const cachedNames = () =>
  Object.keys(
    (mongoose.connection as unknown as { relatedDbs: Record<string, unknown> })
      .relatedDbs,
  );

const fill = (prefix: string) => {
  for (let i = 0; i < MAX_TENANT_CONNECTIONS; i++) {
    getTenantConnection(`${prefix}${i}`);
  }
};

describe('getTenantConnection', () => {
  it('returns the same connection while the tenant is cached', () => {
    expect(getTenantConnection('same')).toBe(getTenantConnection('same'));
  });

  it('keeps only the most recently used tenants', () => {
    fill('a');
    fill('b');

    expect(cachedNames()).toHaveLength(MAX_TENANT_CONNECTIONS);
    expect(cachedNames().every((name) => name.startsWith('b'))).toBe(true);
  });

  it('keeps a tenant that is still in use', () => {
    const busy = getTenantConnection('busy');

    for (let i = 0; i < MAX_TENANT_CONNECTIONS * 2; i++) {
      getTenantConnection(`c${i}`);
      expect(getTenantConnection('busy')).toBe(busy);
    }
  });

  it("releases a tenant's other databases with it", () => {
    getTenantConnection('org').useDb('org_logs', {
      useCache: true,
      noListener: true,
    });
    expect(cachedNames()).toContain('org_logs');

    fill('d');

    expect(cachedNames()).not.toContain('org');
    expect(cachedNames()).not.toContain('org_logs');
  });

  it('checks collections and indexes only the first time', () => {
    const skipped = { autoIndex: false, autoCreate: false };
    const first = getTenantConnection('returning');
    expect(first.config).not.toMatchObject(skipped);

    fill('e');

    const again = getTenantConnection('returning');
    expect(again).not.toBe(first);
    expect(again.config).toMatchObject(skipped);

    expect(getTenantConnection('new').config).not.toMatchObject(skipped);
    expect(mongoose.connection.get('autoIndex')).not.toBe(false);
  });
});
