import { describe, expect, it } from 'vite-plus/test';
import { useCustomers } from './customerAuth.fixture';
import { useTestDatabase } from './db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk', 'base64');

const pngFile = (bytes: Buffer = PNG, name = 'me.png', type = 'image/png') =>
  new File([new Uint8Array(bytes)], name, { type });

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

    expect(avatarUrl).toMatch(/^https?:\/\//);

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

    expect((await t.owner().files.get({ id: file.id })).status).toBe('ready');
  });

  it('takes pictures only, and never someone else’s file', async () => {
    const { me } = await t.signedIn('bad-picture@example.com');

    await expect(
      me.customerAccount.setPicture({ file: pngFile(PNG, 'a.svg', 'image/svg+xml') }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      me.customerAccount.setPicture({ file: pngFile(Buffer.alloc(11 * 1024 * 1024)) }),
    ).rejects.toMatchObject({ status: 400, code: 'FILE_TOO_LARGE' });

    // Naming a stored file would hand its bytes to the customer.
    const secret = await staffFile('contract.png', 'image/png');

    await expect(me.customerAccount.update({ avatarUrl: secret.url })).rejects.toMatchObject({
      status: 400,
    });

    const { avatarUrl } = await me.customerAccount.setPicture({ file: pngFile() });
    const forged = (avatarUrl ?? '').replace(/\/[A-Za-z0-9]+\/([^/]+)$/, `/${secret.id}/$1`);

    expect(forged).toContain(secret.id);
    expect((await open(forged)).status).toBe(404);
  });
});
