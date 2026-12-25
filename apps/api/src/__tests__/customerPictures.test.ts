import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { READ_CONTACTS } from './apiKeySupport';
import { useCustomers } from './customerAuth.fixture';
import { adminDb, useTestDatabase } from './db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk', 'base64');

const pngFile = (bytes: Buffer = PNG, name = 'me.png', type = 'image/png') =>
  new File([new Uint8Array(bytes)], name, { type });

/** Where the web serves erxes: the address a browser on the portal asks. */
const expectAppAddress = (address: string | null) =>
  expect(new URL(address ?? '').origin).toBe(new URL(config.app.url).origin);

/** A customer's picture on a portal: shown with a plain `<img src>`, and set by the customer. */
describe('customer pictures', () => {
  useTestDatabase();

  const t = useCustomers();

  /** Opens an address as an `<img>` on the portal does: no sign-in. */
  const open = (address: string | null) =>
    fetch(t.url(new URL(address ?? '', 'https://none.example.com').pathname));

  /** A file a member stored, ready. */
  const staffFile = async (name: string, contentType: string) => {
    const started = await t.owner().files.createUpload({ name, contentType, size: PNG.length });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: new Uint8Array(PNG),
    });

    return t.owner().files.complete({ id: started.file.id });
  };

  it('shows the picture staff set, and keeps it when the portal sends it back', async () => {
    const { me, customer } = await t.signedIn('staff-picture@example.com');
    const file = await staffFile('anu.png', 'image/png');

    await t.owner().customers.update({ id: customer.id, avatarUrl: file.url });

    const { avatarUrl } = await me.customerAccount.me({});

    expectAppAddress(avatarUrl);

    const shown = await open(avatarUrl);

    expect(shown.status).toBe(200);
    expect(shown.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await shown.arrayBuffer())).toEqual(PNG);

    // A profile form that sends every field back changes nothing.
    await me.customerAccount.update({ firstName: 'Anu', avatarUrl });
    expect((await t.owner().customers.get({ id: customer.id })).avatarUrl).toBe(file.url);
  });

  it('takes a picture from the customer, for the portal and for staff', async () => {
    const { me, customer } = await t.signedIn('own-picture@example.com');
    const first = await me.customerAccount.setPicture({ file: pngFile() });

    expect((await open(first.avatarUrl)).status).toBe(200);
    expect((await me.customerAccount.me({})).avatarUrl).toBe(first.avatarUrl);

    const stored = (await t.owner().customers.get({ id: customer.id })).avatarUrl ?? '';

    expect(stored).toMatch(/^\/core\/v1\/files\/[A-Za-z0-9]+\/download$/);
    expect(
      (await fetch(t.url(stored), { headers: t.headers(await t.token()) })).headers.get(
        'content-type',
      ),
    ).toBe('image/png');

    // A new one replaces it, and `null` clears it: the bytes go too.
    const second = await me.customerAccount.setPicture({ file: pngFile() });

    expect((await open(second.avatarUrl)).status).toBe(200);
    expect((await open(first.avatarUrl)).status).toBe(404);

    expect((await me.customerAccount.update({ avatarUrl: null })).avatarUrl).toBeNull();
    expect((await open(second.avatarUrl)).status).toBe(404);
  });

  it('keeps a file staff uploaded when the customer replaces their picture', async () => {
    const { me, customer } = await t.signedIn('replace-picture@example.com');
    const file = await staffFile('kept.png', 'image/png');

    await t.owner().customers.update({ id: customer.id, avatarUrl: file.url });
    await me.customerAccount.setPicture({ file: pngFile() });

    const { avatarUrl } = await t.owner().customers.get({ id: customer.id });

    expect(avatarUrl).toMatch(/\/download$/);
    expect(avatarUrl).not.toBe(file.url);
    expect((await t.owner().files.get({ id: file.id })).status).toBe('ready');
  });

  it('deletes the customer’s upload when staff clear it, unless another contact shows it', async () => {
    const { me, customer } = await t.signedIn('staff-clears@example.com');
    const shared = await me.customerAccount.setPicture({ file: pngFile() });
    const { avatarUrl } = await t.owner().customers.get({ id: customer.id });
    const other = await t.owner().customers.create({ firstName: 'Twin', avatarUrl });

    await t.owner().customers.update({ id: customer.id, avatarUrl: null });
    expect((await open(shared.avatarUrl)).status).toBe(200);

    await t.owner().customers.update({ id: other.id, avatarUrl: null });
    expect((await open(shared.avatarUrl)).status).toBe(404);
  });

  it('counts companies, and contacts a limited API key can’t see', async () => {
    const { me, customer } = await t.signedIn('limited-key@example.com');
    const shared = await me.customerAccount.setPicture({ file: pngFile() });
    const { avatarUrl } = await t.owner().customers.get({ id: customer.id });
    const company = await t.owner().companies.create({ primaryName: 'Twins LLC', avatarUrl });

    await t.owner().customers.update({ id: customer.id, ownerId: t.ids.owner });

    const { key } = await t.owner().apiKeys.create({
      ...READ_CONTACTS,
      name: 'My contacts',
      areas: { contacts: 'write' },
      ownRecords: true,
      lifetimeDays: 30,
    });

    // The key sees its owner's customer, not the company nobody owns.
    await t.client(key).customers.update({ id: customer.id, avatarUrl: null });
    expect((await open(shared.avatarUrl)).status).toBe(200);

    await t.owner().companies.update({ id: company.id, avatarUrl: null });
    expect((await open(shared.avatarUrl)).status).toBe(404);
  });

  it('gives no open address to a file that is not a picture', async () => {
    const { me, customer } = await t.signedIn('not-a-picture@example.com');
    const file = await staffFile('contract.pdf', 'application/pdf');

    await t.owner().customers.update({ id: customer.id, avatarUrl: file.url });

    expect((await me.customerAccount.me({})).avatarUrl).toBeNull();
  });

  it('keeps no file when the profile can’t take the picture', async () => {
    const { me, customer } = await t.signedIn('failed-picture@example.com');

    // The database refuses this customer's change, after the bytes are stored.
    await adminDb().execute(
      sql.raw(
        `ALTER TABLE core_customers ADD CONSTRAINT no_picture CHECK (id <> '${customer.id}' OR avatar_url IS NULL)`,
      ),
    );

    try {
      await expect(me.customerAccount.setPicture({ file: pngFile() })).rejects.toMatchObject({
        status: 500,
      });
    } finally {
      await adminDb().execute(sql`ALTER TABLE core_customers DROP CONSTRAINT no_picture`);
    }

    const left = await adminDb().execute(
      sql`SELECT 1 FROM core_files WHERE actor_id = ${customer.id} AND status = 'ready'`,
    );

    expect(left.rows).toHaveLength(0);
  });

  it('takes pictures only, and never someone else’s file', async () => {
    const { me } = await t.signedIn('bad-picture@example.com');

    await expect(
      me.customerAccount.setPicture({ file: pngFile(PNG, 'a.svg', 'image/svg+xml') }),
    ).rejects.toMatchObject({ status: 400, code: 'FILE_TYPE_NOT_ALLOWED' });
    await expect(
      me.customerAccount.setPicture({ file: pngFile(Buffer.alloc(11 * 1024 * 1024)) }),
    ).rejects.toMatchObject({ status: 400, code: 'FILE_TOO_LARGE' });

    // Just over the limit, within what the form around it may add.
    await expect(
      me.customerAccount.setPicture({ file: pngFile(Buffer.alloc(10 * 1024 * 1024 + 1)) }),
    ).rejects.toMatchObject({ status: 400, code: 'FILE_TOO_LARGE' });

    // Naming a stored file would hand its bytes to the customer.
    const secret = await staffFile('contract.png', 'image/png');

    await expect(me.customerAccount.update({ avatarUrl: secret.url })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
    });

    const { avatarUrl } = await me.customerAccount.setPicture({ file: pngFile() });
    const forged = (avatarUrl ?? '').replace(/\/[A-Za-z0-9]+\/([^/]+)$/, `/${secret.id}/$1`);

    expect(forged).toContain(secret.id);
    expect((await open(forged)).status).toBe(404);
  });
});
