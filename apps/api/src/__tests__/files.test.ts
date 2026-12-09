import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { HR_SECRET } from './plugin';
import { type CoreClient, useTwoOrgs } from './support';

/** Two-step uploads, signed links, limits and who may see or delete a file. */
describe('files', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** Starts an upload and sends the bytes to its signed link. */
  const upload = async (as: CoreClient, name: string, contentType: string, bytes: Buffer) => {
    const started = await as.files.createUpload({ name, contentType, size: bytes.length });

    const put = await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: bytes,
    });

    return { started, put };
  };

  const uploaded = async (as: CoreClient, name: string, contentType: string, body: string) => {
    const { started } = await upload(as, name, contentType, Buffer.from(body));

    return as.files.complete({ id: started.file.id });
  };

  it('uploads in two steps and serves the file through a signed link', async () => {
    const bytes = Buffer.from('hello erxes');
    const { started, put } = await upload(t.member(), 'notes.txt', 'text/plain', bytes);

    expect(started.file).toMatchObject({
      name: 'notes.txt',
      status: 'pending',
      size: bytes.length,
    });
    expect(put.status).toBe(204);

    const done = await t.member().files.complete({ id: started.file.id });

    expect(done).toMatchObject({ status: 'ready', actorType: 'user', actorId: t.ids.member });

    const got = await t.member().files.get({ id: done.id });
    const download = await fetch(t.url(got.downloadUrl ?? ''));

    expect(await download.text()).toBe('hello erxes');
    expect(download.headers.get('content-disposition')).toMatch(/^inline; filename="notes.txt"/);
    expect(download.headers.get('x-content-type-options')).toBe('nosniff');

    // The stable address redirects signed-in members to a fresh link.
    const redirect = await fetch(t.url(done.url), {
      headers: t.headers(await t.token()),
      redirect: 'manual',
    });

    expect(redirect.status).toBe(302);
    expect(redirect.headers.get('location')).toMatch(/\/core\/v1\/files\/signed\//);
  });

  it('serves a picture uploaded for emails to anyone, and no other file', async () => {
    const png = Buffer.from('fake png bytes');

    const started = await t.member().files.createUpload({
      name: 'banner.png',
      contentType: 'image/png',
      size: png.length,
      public: true,
    });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: png,
    });

    const publicPath = `/core/v1/files/public/${started.file.id}`;

    // Not before the upload is checked.
    expect((await fetch(t.url(publicPath), { redirect: 'manual' })).status).toBe(404);

    const done = await t.member().files.complete({ id: started.file.id });

    expect(done).toMatchObject({ public: true, publicUrl: publicPath });

    // No sign-in: a mail client follows it to the bytes.
    const shown = await fetch(t.url(publicPath));

    expect(shown.status).toBe(200);
    expect(Buffer.from(await shown.arrayBuffer())).toEqual(png);
    expect(shown.headers.get('content-type')).toBe('image/png');

    const own = await uploaded(t.member(), 'notes.txt', 'text/plain', 'private');

    expect(own.publicUrl).toBeNull();
    expect(
      (await fetch(t.url(`/core/v1/files/public/${own.id}`), { redirect: 'manual' })).status,
    ).toBe(404);
    expect(
      (await fetch(t.url('/core/v1/files/public/..%2Fx'), { redirect: 'manual' })).status,
    ).toBe(404);

    // Only pictures every mail client draws can be public: never SVG, which can carry script.
    await expect(
      t.member().files.createUpload({
        name: 'logo.svg',
        contentType: 'image/svg+xml',
        size: 10,
        public: true,
      }),
    ).rejects.toMatchObject({ status: 400, code: 'FILE_TYPE_NOT_ALLOWED' });

    await t.member().files.remove({ id: done.id });
    expect((await fetch(t.url(publicPath), { redirect: 'manual' })).status).toBe(404);
  });

  it('serves risky types as downloads, never inline', async () => {
    const done = await uploaded(t.member(), 'page.html', 'text/html', '<script>1</script>');
    const got = await t.member().files.get({ id: done.id });
    const download = await fetch(t.url(got.downloadUrl ?? ''));

    expect(download.headers.get('content-disposition')).toMatch(/^attachment;/);
    expect(download.headers.get('content-security-policy')).toContain('sandbox');
  });

  it('rejects bytes that differ from what was declared', async () => {
    const started = await t
      .member()
      .files.createUpload({ name: 'a.txt', contentType: 'text/plain', size: 3 });

    const put = await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: Buffer.from('longer than three'),
    });

    expect(put.status).toBe(400);
    await expect(t.member().files.complete({ id: started.file.id })).rejects.toMatchObject({
      status: 409,
      code: 'UPLOAD_INCOMPLETE',
    });
  });

  it('refuses forged or reused-for-another-purpose links', async () => {
    const { started } = await upload(t.member(), 'b.txt', 'text/plain', Buffer.from('b'));
    const token = started.upload.url.split('/').at(-1) ?? '';
    const forged = `${token.split('.')[0]}.AAAA`;

    expect((await fetch(t.url(`/core/v1/files/signed/${forged}`))).status).toBe(403);
    // An upload link can't be used to read.
    expect((await fetch(t.url(`/core/v1/files/signed/${token}`))).status).toBe(403);
  });

  it('applies the deployment limit, the blocked list and the organisation settings', async () => {
    const create = (name: string, contentType: string, size = 1) =>
      t.member().files.createUpload({ name, contentType, size });

    await expect(create('big.zip', 'application/zip', 6 * 1024 * 1024)).rejects.toMatchObject({
      status: 400,
      code: 'FILE_TOO_LARGE',
    });
    await expect(create('setup.exe', 'application/octet-stream', 10)).rejects.toMatchObject({
      code: 'FILE_TYPE_NOT_ALLOWED',
    });
    await expect(
      t.member().files.updateSettings({ maxSizeMb: 1, allowedTypes: [] }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      t.owner().files.updateSettings({ maxSizeMb: 50, allowedTypes: [] }),
    ).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });

    expect(
      await t.owner().files.updateSettings({ maxSizeMb: 2, allowedTypes: ['image/*', '.PDF'] }),
    ).toMatchObject({
      maxSizeMb: 2,
      allowedTypes: ['image/*', '.pdf'],
      limitMb: 5,
      storage: 'local',
    });
    await expect(create('a.txt', 'text/plain')).rejects.toMatchObject({
      code: 'FILE_TYPE_NOT_ALLOWED',
    });
    expect((await create('a.png', 'image/png')).file.status).toBe('pending');
    expect((await create('Report.PDF', 'application/pdf')).file.status).toBe('pending');

    await t.owner().files.updateSettings({ maxSizeMb: 5, allowedTypes: [] });
  });

  it('keeps files inside their organisation and lets only the uploader or a manager delete', async () => {
    const { started } = await upload(t.member(), 'c.txt', 'text/plain', Buffer.from('c'));
    const { id } = started.file;

    // Only the uploader can finish an upload.
    await expect(t.owner().files.complete({ id })).rejects.toMatchObject({ status: 404 });
    await t.member().files.complete({ id });

    await expect(t.other().files.get({ id })).rejects.toMatchObject({ status: 404 });

    const download = await fetch(t.url(`/core/v1/files/${id}/download`), {
      headers: t.headers(await t.token(t.ids.otherOwner, t.ids.otherOrg)),
    });

    expect(download.status).toBe(404);

    const list = await t.owner().files.list({ ids: `${id},missing` });

    expect(list.data.map((file) => file.id)).toEqual([id]);

    const ownerFile = await uploaded(t.owner(), 'd.txt', 'text/plain', 'd');

    await expect(t.member().files.remove({ id: ownerFile.id })).rejects.toMatchObject({
      status: 403,
    });
    await t.owner().files.remove({ id });
    await expect(t.owner().files.get({ id })).rejects.toMatchObject({ status: 404 });
  });

  it('lets plugins upload for an organisation', async () => {
    const file = { name: 'x.txt', contentType: 'text/plain', size: 1 };

    // The client secret itself is never accepted on API calls…
    await expect(t.client(HR_SECRET).files.createUpload(file)).rejects.toMatchObject({
      status: 401,
    });
    // …and the deployment-wide token (no organisation) only updates the manifest.
    await expect(t.client(await t.pluginToken()).files.createUpload(file)).rejects.toMatchObject({
      status: 403,
      code: 'ORG_REQUIRED',
    });

    const viaPlugin = await t
      .hr()
      .files.createUpload({ name: 'contract.pdf', contentType: 'application/pdf', size: 4 });

    expect(viaPlugin.file).toMatchObject({
      source: 'hr',
      actorType: 'plugin',
      actorId: 'hr',
    });
  });

  it("gives a plugin a link browsers open on erxes's address, not the plugin's", async () => {
    const done = await uploaded(t.member(), 'photo.txt', 'text/plain', 'pixels');

    // A member's browser opens the signed path on core's own origin…
    expect((await t.member().files.get({ id: done.id })).downloadUrl).toMatch(
      /^\/core\/v1\/files\/signed\//,
    );

    // …a plugin hands it to browsers on its own, so it gets the address under APP_URL.
    const link = (await t.hr().files.get({ id: done.id })).downloadUrl ?? '';

    expect(link).toMatch(/^https?:\/\/[^/]+\/core\/v1\/files\/signed\//);
    expect(await (await fetch(t.url(new URL(link).pathname))).text()).toBe('pixels');
  });

  it('makes an uploaded picture public later: the uploader, a moderator or a plugin', async () => {
    const photo = await uploaded(t.member(), 'teacher.png', 'image/png', 'pixels');
    const publicPath = `/core/v1/files/public/${photo.id}`;

    expect(photo.publicUrl).toBeNull();
    expect((await fetch(t.url(publicPath), { redirect: 'manual' })).status).toBe(404);

    await expect(t.member().files.publish({ id: photo.id })).resolves.toMatchObject({
      public: true,
      publicUrl: publicPath,
    });
    expect(await (await fetch(t.url(publicPath))).text()).toBe('pixels');
    await expect(t.member().files.publish({ id: photo.id })).resolves.toMatchObject({
      public: true,
    });

    const notes = await uploaded(t.member(), 'notes.txt', 'text/plain', 'private');

    await expect(t.member().files.publish({ id: notes.id })).rejects.toMatchObject({
      status: 400,
      code: 'FILE_TYPE_NOT_ALLOWED',
    });

    const logo = await uploaded(t.owner(), 'logo.png', 'image/png', 'logo');

    await expect(t.member().files.publish({ id: logo.id })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
    await expect(t.other().files.publish({ id: logo.id })).rejects.toMatchObject({ status: 404 });

    const viaPlugin = await t.hr().files.publish({ id: logo.id });

    expect(viaPlugin.publicUrl).toMatch(/^https?:\/\/[^/]+\/core\/v1\/files\/public\//);
    expect((await t.hr().files.list({ ids: logo.id })).data[0]?.publicUrl).toBe(
      viaPlugin.publicUrl,
    );
    expect((await t.owner().files.get({ id: logo.id })).publicUrl).toBe(
      `/core/v1/files/public/${logo.id}`,
    );
    expect(await (await fetch(t.url(`/core/v1/files/public/${logo.id}`))).text()).toBe('logo');
  });
});
