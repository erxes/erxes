import { auditLogs, files, organizations, paymentInvoices, users, withOrg } from '@erxes/core-db';
import { eq, sql, type SQL } from 'drizzle-orm';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { localPath } from '~/modules/files/storage';
import { adminDb, useTestDatabase } from './db';
import { setUpHr } from './hrPlugin';
import { handoff, useSaas } from './saasSupport';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';

/** The workspace erxes.io makes at the deleted one's address. */
const NEW_ACME = 'newAcme000000001';

const DAY = 24 * 3600 * 1000;
const rows = async (query: SQL) => (await adminDb().execute(query)).rows.length;

/** What is left of an organisation, read as the owner (no row level security). */
const leftOf = async (orgId: string) => ({
  organization: await rows(
    sql`select 1 from ${organizations} where ${organizations.id} = ${orgId}`,
  ),
  users: await rows(sql`select 1 from ${users} where ${users.orgId} = ${orgId}`),
  audit: await rows(sql`select 1 from ${auditLogs} where ${auditLogs.orgId} = ${orgId}`),
  invoices: await rows(
    sql`select 1 from ${paymentInvoices} where ${paymentInvoices.orgId} = ${orgId}`,
  ),
  employees: await rows(sql`select 1 from hr_employees where org_id = ${orgId}`),
  dataSchema: await rows(sql`select 1 from pg_namespace where nspname = ${`data_${orgId}`}`),
});

describe('SaaS: erxes.io deletes a workspace', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const saas = useSaas(t);
  const { fromErxesIo } = saas;

  let fileKey = '';

  it('has a workspace with plugin data, a paid invoice, a data extension schema and a stored file', async () => {
    // An invoice holds on to its gateway without a cascade: it must go before the gateway does.
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });

    const invoice = await t.hr().payments.createInvoice({
      amount: 1000,
      description: 'Order #1',
      referenceType: 'order',
      referenceId: 'o1',
    });

    expect(await t.owner().payments.payTestInvoice({ id: invoice.id })).toMatchObject({
      status: 'paid',
    });

    await setUpHr(t);
    saas.enable();
    await withOrg(t.ids.org, (tx) => tx.execute(sql`select core_data_scope_schema()`));

    const bytes = Buffer.from('payroll for march');

    const started = await t.owner().files.createUpload({
      name: 'payroll.txt',
      contentType: 'text/plain',
      size: bytes.length,
    });

    const put = await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: bytes,
    });

    expect(put.ok).toBe(true);
    await t.owner().files.complete({ id: started.file.id });

    const [file] = await adminDb()
      .select({ key: files.key })
      .from(files)
      .where(eq(files.id, started.file.id));

    fileKey = file?.key ?? '';
    expect(existsSync(localPath(fileKey))).toBe(true);

    const before = await leftOf(t.ids.org);

    expect(before).toMatchObject({ organization: 1, employees: 1, invoices: 1, dataSchema: 1 });
    expect(before.audit).toBeGreaterThan(0);
  });

  it('only erxes.io may delete it', async () => {
    const answer = await fromErxesIo('DELETE', `/organizations/${t.ids.org}`, undefined, 'nope');

    expect(answer.status).toBe(401);
    expect((await leftOf(t.ids.org)).organization).toBe(1);
  });

  it('locks everyone out at once and keeps everything for 30 days', async () => {
    const answer = await fromErxesIo('DELETE', `/organizations/${t.ids.org}`);

    const { deletedAt, purgeAt } = z
      .object({
        organizationStatus: z.literal('deleting'),
        deletedAt: z.iso.datetime({ offset: true }),
        purgeAt: z.iso.datetime({ offset: true }),
      })
      .parse(answer.body);

    expect(answer.status).toBe(202);
    expect(Date.parse(purgeAt) - Date.parse(deletedAt)).toBe(30 * DAY);
    await expect(t.owner().customers.list({})).rejects.toMatchObject({
      code: 'ORGANIZATION_DISABLED',
    });
    // erxes.io can't open it again by changing it; only a restore can.
    expect(
      await fromErxesIo('PUT', `/organizations/${t.ids.org}`, {
        organization: { subdomain: 'acme', name: 'Acme' },
        status: 'active',
      }),
    ).toMatchObject({ status: 409, body: { code: 'WORKSPACE_DELETED' } });
    expect((await fromErxesIo('GET', `/organizations/${t.ids.org}`)).body).toMatchObject({
      deletedAt,
      purgeAt,
    });

    // Its job waits for the window; run early, it still removes nothing.
    await makeDue();
    await settle();

    expect(await leftOf(t.ids.org)).toMatchObject({ organization: 1, employees: 1, invoices: 1 });
    expect(existsSync(localPath(fileKey))).toBe(true);
  });

  it('opens again as it was when erxes.io restores it within the window', async () => {
    expect(await fromErxesIo('POST', `/organizations/${t.ids.org}/restore`)).toEqual({
      status: 200,
      body: { organizationStatus: 'active' },
    });
    expect((await t.owner().customers.list({})).data).toBeInstanceOf(Array);
    expect((await fromErxesIo('GET', `/organizations/${t.ids.org}`)).body).toMatchObject({
      organizationStatus: 'active',
      deletedAt: null,
      purgeAt: null,
    });
    // Restoring twice changes nothing.
    expect((await fromErxesIo('POST', `/organizations/${t.ids.org}/restore`)).status).toBe(200);
  });

  it('with now=true, removes it at once: no restore, and its address goes to a new workspace', async () => {
    const answer = await fromErxesIo('DELETE', `/organizations/${t.ids.org}?now=true`);

    expect(answer.status).toBe(202);
    expect(await fromErxesIo('POST', `/organizations/${t.ids.org}/restore`)).toMatchObject({
      status: 409,
      body: { code: 'RESTORE_TOO_LATE' },
    });

    // erxes.io may make a workspace at the same address before the removal finishes.
    const again = await fromErxesIo('PUT', `/organizations/${NEW_ACME}`, {
      organization: { subdomain: 'acme', name: 'Acme again' },
      owner: { email: 'owner@acme.mn' },
    });

    expect(again.status).toBe(201);

    // Its address leads to the new workspace, not to the one being deleted.
    const opened = await fetch(
      t.url(`/core/v1/saas/login?token=${await handoff('owner@acme.mn')}`),
      {
        redirect: 'manual',
        headers: { 'x-forwarded-host': 'acme.next.erxes.io' },
      },
    );

    expect(opened.headers.get('location')).toBe('/');

    const session = opened.headers
      .getSetCookie()
      .find((item) => item.startsWith('erxes_session='))
      ?.split(';')[0];

    expect((await t.browser(session).api.auth.me({})).organization.id).toBe(NEW_ACME);

    await settle();

    expect(await leftOf(t.ids.org)).toEqual({
      organization: 0,
      users: 0,
      audit: 0,
      invoices: 0,
      employees: 0,
      dataSchema: 0,
    });
    expect(existsSync(localPath(fileKey))).toBe(false);
  });

  it('leaves the other workspaces as they were, the new one at its address too', async () => {
    expect(await leftOf(t.ids.otherOrg)).toMatchObject({
      organization: 1,
      users: 1,
      employees: 1,
    });
    expect((await t.other().customers.list({})).totalCount).toBe(0);

    const [made] = await adminDb()
      .select({ subdomain: organizations.subdomain })
      .from(organizations)
      .where(eq(organizations.id, NEW_ACME));

    expect(made).toEqual({ subdomain: 'acme' });
    expect((await leftOf(NEW_ACME)).users).toBe(1);
  });

  it('answers 404 once it is gone', async () => {
    expect((await fromErxesIo('DELETE', `/organizations/${t.ids.org}`)).status).toBe(404);
  });
});
