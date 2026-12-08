import { LoyaltyChanged, monthsLater } from '@erxes/core-contract';
import { events, newId } from '@erxes/core-db';
import type { LoyaltyDriver } from '@erxes/plugin-sdk/testing';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, vi } from 'vite-plus/test';
import { runDaily } from '~/modules/loyalty/daily';
import { createOrganization } from '~/modules/organizations/organizations.service';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { adminDb, currentToken } from './db';
import { type CoreClient, useTestServer } from './support';

const DAY = 24 * 60 * 60_000;

/**
 * The clock every loyalty time reads: `Date`, faked for the file (the API runs in this
 * process). It keeps real time plus how far `advance` moved it, and every call reads a later
 * millisecond than the one before, so writes keep their order.
 */
const loyaltyClock = () => {
  let ahead = 0;
  let last = 0;

  const tick = () => {
    last = Math.max(vi.getRealSystemTime() + ahead, last + 1);
    vi.setSystemTime(last);

    return new Date(last);
  };

  return {
    tick,
    now: () => new Date(last),
    /** Calendar months in UTC, then days, from the clock's now. */
    advance: (by: { months?: number; days?: number }) => {
      const moved = monthsLater(tick(), by.months ?? 0).getTime() + (by.days ?? 0) * DAY;

      ahead = moved - vi.getRealSystemTime();
      tick();
    },
  };
};

/** What the payload stores as ISO strings, back as the dates the event's schema reads. */
const asDates = (key: string, value: unknown) =>
  (key === 'createdAt' || key === 'expiresAt') && typeof value === 'string'
    ? new Date(value)
    : value;

/** The organisation's `core.loyalty.changed` payloads, oldest first. */
export const loyaltyChanges = async (orgId: string) => {
  const rows = await adminDb()
    .select({ payload: events.payload })
    .from(events)
    .where(and(eq(events.orgId, orgId), eq(events.type, 'core.loyalty.changed')))
    .orderBy(asc(events.createdAt), asc(events.id));

  return rows.map((row) => LoyaltyChanged.parse(JSON.parse(JSON.stringify(row.payload), asDates)));
};

/** The two plugins the scenarios use, each with both loyalty scopes wherever it is installed. */
const PLUGINS = ['shop', 'kiosk'] as const;

/**
 * Core behind the SDK's `LoyaltyDriver`: `driver()` makes a fresh organisation (the plugins
 * install there with their scopes), its owner as the member, customers and companies made
 * through the API, and the daily job and merges run as core runs them, on the faked clock.
 */
export const useLoyaltyDriver = () => {
  const server = useTestServer();
  const clock = loyaltyClock();
  const secrets = new Map<string, string>();
  const tokens = new Map<string, { token: string; until: number }>();
  let made = 0;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    clock.tick();

    for (const name of PLUGINS) {
      const secret = await rotatePluginSecret(name);

      const { access_token: manifestToken } = await server.client().plugins.token({
        grant_type: 'client_credentials',
        client_id: name,
        client_secret: secret,
      });

      await server.client(manifestToken).plugins.registerManifest({
        title: name,
        version: '1',
        scopes: ['loyalty:read', 'loyalty:write', 'customers:read'],
      });
      secrets.set(name, secret);
    }
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  /** The plugin's token for the organisation, asked again shortly before it expires. */
  const pluginToken = (name: string, orgId: string) => async () => {
    const now = clock.tick().getTime();
    const held = tokens.get(`${name}|${orgId}`);

    if (held && held.until > now) return held.token;

    const issued = await server.client().plugins.token({
      grant_type: 'client_credentials',
      client_id: name,
      client_secret: secrets.get(name) ?? '',
      org: orgId,
    });

    tokens.set(`${name}|${orgId}`, {
      token: issued.access_token,
      until: now + (issued.expires_in - 60) * 1000,
    });

    return issued.access_token;
  };

  return async (): Promise<LoyaltyDriver> => {
    made += 1;

    const { organization, owner } = await createOrganization({
      subdomain: `loyalty-${made}`,
      name: `Loyalty ${made}`,
      owner: { email: `owner@loyalty-${made}.test` },
    });

    const orgId = organization.id;

    const member = server.client(() => {
      clock.tick();

      return currentToken(owner.id, orgId);
    });

    const plugins = new Map<string, CoreClient>(
      PLUGINS.map((name) => [name, server.client(pluginToken(name, orgId))]),
    );

    return {
      plugins: PLUGINS,
      plugin: (name) => {
        const client = plugins.get(name);

        if (!client) throw new Error(`No plugin ${name} in the driver`);

        return client;
      },
      member: () => member,
      owner: async (type) =>
        type === 'customer'
          ? (await member.customers.create({ firstName: 'Bat' })).id
          : (await member.companies.create({ primaryName: `Company ${newId(8)}` })).id,
      unknownOwner: () => Promise.resolve(newId()),
      now: () => Promise.resolve(clock.now()),
      advance: (by) => Promise.resolve(clock.advance(by)),
      daily: () => runDaily(clock.tick()),
      merge: async (type, keepId, mergedId) => {
        const merge = { ids: [keepId, mergedId], keepId };

        await (type === 'customer' ? member.customers.merge(merge) : member.companies.merge(merge));
      },
      changed: () => loyaltyChanges(orgId),
    };
  };
};
