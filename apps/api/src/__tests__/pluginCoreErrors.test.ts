import { coreAnswered, createCoreClient, passCoreError } from '@erxes/plugin-sdk';
import { createServer as createHttpServer, type ServerResponse } from 'node:http';
import { createServer } from 'node:net';
import { describe, expect, it } from 'vite-plus/test';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

/** A local port nothing listens on. */
const closedPort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();

    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();

      probe.close(() =>
        typeof address === 'object' && address
          ? resolve(address.port)
          : reject(new Error('no port')),
      );
    });
  });

/** What a failed call threw; undefined when it worked. */
const failure = (call: Promise<unknown>) =>
  call.then(
    () => undefined,
    (error: unknown) => error,
  );

describe("core's errors as a plugin passes them on (@erxes/plugin-sdk)", () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it("passes core's 4xx on with its code and field, and only an unreachable core as 503", async () => {
    const core = createCoreClient({
      coreUrl: t.url(''),
      plugin: 'hr',
      clientSecret: await rotatePluginSecret('hr'),
    });

    const customers = core.forOrg(t.ids.org).customers;
    const passOn = passCoreError('customers');

    await expect(
      customers.findOrCreate({ primaryEmail: 'not-an-email' }).catch(passOn),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
      data: { issues: [{ path: ['primaryEmail'] }] },
    });
    await expect(customers.get({ id: 'no-such-customer' }).catch(passOn)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });

    await customers.create({ primaryEmail: 'taken@mail.mn' });
    await expect(
      customers.create({ primaryEmail: 'taken@mail.mn' }).catch(passOn),
    ).rejects.toMatchObject({ status: 409, code: 'TAKEN', data: { field: 'primaryEmail' } });

    const down = createCoreClient({
      coreUrl: `http://127.0.0.1:${await closedPort()}`,
      plugin: 'hr',
      clientSecret: 'any-secret',
    });

    await expect(
      down.forOrg(t.ids.org).customers.get({ id: 'x' }).catch(passOn),
    ).rejects.toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'erxes customers could not be reached. Try again shortly.',
    });

    // Core refusing the plugin's own secret is not the caller's fault either.
    const refused = createCoreClient({
      coreUrl: t.url(''),
      plugin: 'hr',
      clientSecret: 'wrong-secret',
    });

    await expect(
      refused.forOrg(t.ids.org).customers.get({ id: 'x' }).catch(passOn),
    ).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });

  it("tells core's answer from core not being reached in time, as a till asks", async () => {
    const core = createCoreClient({
      coreUrl: t.url(''),
      plugin: 'hr',
      clientSecret: await rotatePluginSecret('hr'),
    });

    const customers = core.forOrg(t.ids.org).customers;

    expect(coreAnswered(await failure(customers.get({ id: 'no-such-customer' })))).toBe(true);
    expect(
      coreAnswered(await failure(customers.get({ id: 'x' }, { signal: AbortSignal.abort() }))),
    ).toBe(false);

    const down = createCoreClient({
      coreUrl: `http://127.0.0.1:${await closedPort()}`,
      plugin: 'hr',
      clientSecret: 'any-secret',
    });

    expect(coreAnswered(await failure(down.forOrg(t.ids.org).customers.get({ id: 'x' })))).toBe(
      false,
    );
  });

  it("keeps a till's deadline while a fresh client still waits for its token", async () => {
    // A core that takes every request and answers none, the token request included.
    const held = new Set<ServerResponse>();
    const slow = createHttpServer((_, response) => held.add(response));

    await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve));

    const address = slow.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    try {
      const core = createCoreClient({
        coreUrl: `http://127.0.0.1:${port}`,
        plugin: 'hr',
        clientSecret: 'any-secret',
      });

      const started = Date.now();

      const error = await failure(
        core.forOrg(t.ids.org).customers.get({ id: 'x' }, { signal: AbortSignal.timeout(300) }),
      );

      expect(coreAnswered(error)).toBe(false);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally {
      for (const response of held) response.destroy();
      await new Promise((resolve) => slow.close(resolve));
    }
  });
});
