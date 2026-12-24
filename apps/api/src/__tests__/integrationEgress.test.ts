import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('member-configured payment and banking addresses', () => {
  useTestDatabase();
  const t = useTwoOrgs();

  let allowPrivate: boolean;

  beforeEach(() => {
    allowPrivate = config.outbound.allowPrivate;
    config.outbound.allowPrivate = false;
  });

  afterEach(() => {
    config.outbound.allowPrivate = allowPrivate;
  });

  it.each([
    { key: 'hipay', name: 'HiPay', keys: { entityId: 'merchant', clientSecret: 'test-secret' } },
    { key: 'tdb', name: 'TDB', keys: { username: 'merchant', password: 'test-password' } },
    {
      key: 'golomt-cgw',
      name: 'Golomt Bank corporate gateway',
      keys: {
        registerNumber: '12345',
        username: 'merchant',
        password: 'test-password',
        clientId: 'merchant',
        sessionKey: 'sessionkey123456',
        ivKey: 'ivkey12345678901',
      },
    },
    {
      key: 'tdb-cgw',
      name: 'TDB corporate gateway',
      keys: { clientId: 'merchant', clientSecret: 'test-secret' },
    },
  ])('rejects the address before connecting for $key', async ({ key, name, keys }) => {
    await expect(
      t.owner().integrations.connect({
        key,
        name: key,
        keys: { ...keys, apiUrl: 'https://127.0.0.1:1' },
      }),
    ).rejects.toMatchObject({
      code: 'GATEWAY_REFUSED',
      message: `${name} refused these credentials: Private and local addresses are not allowed`,
    });
  });
});
