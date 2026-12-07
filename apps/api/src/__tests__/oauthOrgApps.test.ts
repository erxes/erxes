import { auditLogs } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { randomToken, sha256 } from '~/lib/crypto';
import { READ_CONTACTS } from './apiKeySupport';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const REDIRECT = 'https://zapier.example.com/oauth/return';

const Tokens = z.object({ access_token: z.string(), refresh_token: z.string() });

const CONTACTS = { ...READ_CONTACTS, lifetimeDays: null };

describe('OAuth apps an organisation makes', { timeout: 300_000 }, () => {
  useTestDatabase();

  const two = useTwoOrgs();

  const makeApp = async (access: 'read' | 'write' = 'write') => {
    const made = await two.owner().apiKeys.create({
      ...CONTACTS,
      name: 'Zapier',
      type: 'oauth',
      areas: { contacts: access },
    });

    return { id: made.apiKey.id, secret: made.key };
  };

  const redirectsOf = async (appId: string) =>
    (await two.owner().apiKeys.list()).data.find((key) => key.id === appId)?.redirectUris;

  const authorize = async (
    appId: string,
    user: string,
    org: string,
    challenge: string,
    redirect = REDIRECT,
  ) => {
    const url = new URL(two.url('/core/v1/oauth/authorize'));

    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: appId,
      redirect_uri: redirect,
      state: 's-1',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();

    return fetch(url, {
      redirect: 'manual',
      headers: { cookie: `erxes_session=${await two.token(user, org)}` },
    });
  };

  const token = (body: Record<string, string>, headers: Record<string, string> = {}) =>
    fetch(two.url('/core/v1/oauth/token'), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(body),
    });

  const connect = async (app: { id: string; secret: string }, user: string) => {
    const verifier = randomToken(32);
    const asked = await authorize(app.id, user, two.ids.org, sha256(verifier, 'base64url'));
    const page = new URL(asked.headers.get('location') ?? '', two.url('/'));
    const request = page.searchParams.get('request') ?? '';
    const member = two.client({ user, org: two.ids.org });
    const consent = await member.oauthConsent.get({ request });
    const { redirectTo } = await member.oauthConsent.decide({ request, allow: true });

    const form = {
      grant_type: 'authorization_code',
      client_id: app.id,
      code: new URL(redirectTo).searchParams.get('code') ?? '',
      redirect_uri: REDIRECT,
      code_verifier: verifier,
    };

    const answer = await token({ ...form, client_secret: app.secret });

    return { page, consent, form, tokens: Tokens.parse(await answer.json()) };
  };

  it('saves its redirect address when its maker first connects it, and no one else’s', async () => {
    const app = await makeApp();
    const early = await authorize(app.id, two.ids.member, two.ids.org, 'c'.repeat(43));

    expect(early.status).toBe(400);
    expect(await early.json()).toMatchObject({ error: 'invalid_request' });

    const unsafe = await authorize(
      app.id,
      two.ids.owner,
      two.ids.org,
      'c'.repeat(43),
      'http://evil.example/return',
    );

    expect(unsafe.status).toBe(400);

    const asked = await authorize(app.id, two.ids.owner, two.ids.org, 'c'.repeat(43));

    const request = new URL(asked.headers.get('location') ?? '', two.url('/')).searchParams.get(
      'request',
    );

    expect(await two.owner().oauthConsent.get({ request: request ?? '' })).toMatchObject({
      newRedirect: true,
      redirectHost: 'zapier.example.com',
    });
    expect(await two.owner().oauthConsent.decide({ request: request ?? '', allow: false })).toEqual(
      { redirectTo: '/' },
    );
    expect(await redirectsOf(app.id)).toEqual([]);

    await connect(app, two.ids.owner);

    expect(await redirectsOf(app.id)).toEqual([REDIRECT]);

    const elsewhere = await authorize(
      app.id,
      two.ids.member,
      two.ids.org,
      'c'.repeat(43),
      'https://other.example.com/return',
    );

    expect(elsewhere.status).toBe(400);

    const renamed = await two.owner().apiKeys.update({
      ...CONTACTS,
      id: app.id,
      name: 'Zapier sync',
      lifetimeDays: undefined,
    });

    expect(renamed.redirectUris).toEqual([REDIRECT]);
    expect((await connect(app, two.ids.member)).consent.newRedirect).toBe(false);
  });

  it('works as the member who connects it, within the app and that member’s role', async () => {
    const app = await makeApp();

    await connect(app, two.ids.owner);

    const member = await connect(app, two.ids.member);

    expect(member.page.pathname).toBe('/connect');
    expect(member.consent).toMatchObject({
      app: 'Zapier',
      organisation: 'Acme',
      redirectHost: 'zapier.example.com',
      access: { kind: 'regular', areas: { contacts: 'write' } },
    });

    const asMember = two.client(member.tokens.access_token);
    const made = await asMember.customers.create({ firstName: 'Bold' });

    const [entry] = await adminDb()
      .select({ actorId: auditLogs.actorId })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'customer.created'), eq(auditLogs.targetId, made.id)));

    expect(entry).toEqual({ actorId: two.ids.member });

    await expect(asMember.customers.remove({ ids: [made.id] })).rejects.toMatchObject({
      status: 403,
    });
    await expect(asMember.users.list({})).rejects.toMatchObject({ status: 403 });

    const owner = await connect(app, two.ids.owner);

    expect(
      await two.client(owner.tokens.access_token).customers.remove({ ids: [made.id] }),
    ).toEqual({ removed: 1 });

    const connected = await adminDb()
      .select({ actorId: auditLogs.actorId, targetType: auditLogs.targetType })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, 'auth.app_connected'), eq(auditLogs.targetId, app.id)));

    expect(connected).toContainEqual({ actorId: two.ids.member, targetType: 'api_key' });
  });

  it('gives tokens only with the app’s secret, in the form or as Basic, and refreshes them', async () => {
    const app = await makeApp('read');

    await connect(app, two.ids.owner);

    const { form } = await connect(app, two.ids.member);

    expect((await token(form)).status).toBe(401);
    expect((await token({ ...form, client_secret: `${app.secret}x` })).status).toBe(401);

    const again = await connect(app, two.ids.member);
    const basic = `Basic ${Buffer.from(`${app.id}:${app.secret}`).toString('base64')}`;

    const refreshed = await token(
      { grant_type: 'refresh_token', refresh_token: again.tokens.refresh_token },
      { authorization: basic },
    );

    const fresh = Tokens.parse(await refreshed.json());

    await two.client(fresh.access_token).customers.list({});
    await expect(
      two.client(fresh.access_token).customers.create({ firstName: 'No' }),
    ).rejects.toMatchObject({ status: 403, code: 'KEY_NOT_ALLOWED' });
  });

  it('is not an API key, and only its own organisation’s members connect it', async () => {
    const app = await makeApp('read');

    await expect(
      two.client(`erxes_${app.id}.${app.secret}`).customers.list({}),
    ).rejects.toMatchObject({ status: 401 });

    const outsider = await authorize(app.id, two.ids.otherOwner, two.ids.otherOrg, 'c'.repeat(43));

    expect(outsider.status).toBe(400);
    expect(await outsider.json()).toMatchObject({ error: 'invalid_client' });

    const listed = (await two.owner().apiKeys.list()).data.find((key) => key.id === app.id);

    expect(listed).toMatchObject({ redirectUris: [], type: 'oauth' });
    expect((await two.other().apiKeys.list()).data).toEqual([]);
  });

  it('stops at once when it is revoked', async () => {
    const app = await makeApp('read');
    const { tokens } = await connect(app, two.ids.owner);

    await two.client(tokens.access_token).customers.list({});
    await two.owner().apiKeys.remove({ id: app.id });

    await expect(two.client(tokens.access_token).customers.list({})).rejects.toMatchObject({
      status: 401,
    });

    const refreshed = await token({
      grant_type: 'refresh_token',
      client_id: app.id,
      client_secret: app.secret,
      refresh_token: tokens.refresh_token,
    });

    expect(refreshed.status).toBe(401);
  });

  it('takes safe redirect addresses only, and a plain key takes none', async () => {
    const rules = { ...CONTACTS, name: 'Sync' };

    await expect(
      two.owner().apiKeys.create({ ...rules, redirectUris: [REDIRECT] }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      two
        .owner()
        .apiKeys.create({ ...rules, type: 'oauth', redirectUris: ['http://evil.example'] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      two.owner().apiKeys.create({ ...rules, type: 'oauth', redirectUris: ['not an address'] }),
    ).rejects.toMatchObject({ status: 400 });

    const app = await makeApp('read');

    for (const address of ['not an address', 'https://zapier.example.com/return#']) {
      const asked = await authorize(app.id, two.ids.owner, two.ids.org, 'c'.repeat(43), address);

      expect(asked.status).toBe(400);
    }

    expect(await redirectsOf(app.id)).toEqual([]);
  });
});
