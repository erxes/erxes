import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { type CoreClient, useTwoOrgs } from './support';

/** What the other app's incoming webhook receives. */
const Posted = z.object({ text: z.string() });

/** A part of the contacts page, with its picture. */
const part = (snapshotId: string) => ({
  id: 'part-1',
  title: 'Open deals',
  path: '/contacts?tag=vip',
  text: 'Open deals\nAcme 12,000,000₮',
  snapshot: snapshotId,
  width: 640,
  height: 320,
  locator: { steps: [0, 2, 1, 4], label: 'Open deals' },
});

/** Parts of erxes pages sent in chat: kept with the message, and linked over bridges. */
describe('chat sections', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let app: Server;
  const posted: string[] = [];

  beforeAll(async () => {
    app = createServer((req, res) => {
      let body = '';

      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        posted.push(Posted.parse(JSON.parse(body)).text);
        res.end('ok');
      });
    }).listen(0);
    await once(app, 'listening');
  });

  afterAll(() => app.close());

  /** A picture of the part, as the picker uploads it. */
  const snapshot = async (as: CoreClient) => {
    const bytes = Buffer.from('png');

    const started = await as.files.createUpload({
      name: 'page-selection.png',
      contentType: 'image/png',
      size: bytes.length,
    });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: bytes,
    });

    return (await as.files.complete({ id: started.file.id })).id;
  };

  it('keeps the parts a message points to, for everyone who reads it', async () => {
    const channel = await t.owner().chat.create({ name: 'pipeline' });
    const section = part(await snapshot(t.owner()));

    const sent = await t.owner().chatMessages.send({
      channelId: channel.id,
      body: 'Look at these',
      sections: [section],
    });

    expect(sent.sections).toEqual([section]);
    expect((await t.owner().chatMessages.get({ id: sent.id })).sections).toEqual([section]);
  });

  it('refuses a part that points outside erxes', async () => {
    const channel = await t.owner().chat.create({ name: 'outside' });
    const section = { ...part(await snapshot(t.owner())), path: 'https://example.com/' };

    await expect(
      t.owner().chatMessages.send({ channelId: channel.id, body: 'Look', sections: [section] }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('sends a link to the part over a bridge, which opens it in erxes', async () => {
    const address = app.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    const connection = await t.owner().integrations.connect({
      key: 'webhook',
      name: 'Mattermost',
      keys: { outgoingUrl: `http://127.0.0.1:${address.port}/incoming` },
    });

    const channel = await t.owner().chat.create({ name: 'sales' });

    await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId: connection.id,
      name: 'Mattermost',
    });
    await settle();

    const section = part(await snapshot(t.owner()));

    const sent = await t.owner().chatMessages.send({
      channelId: channel.id,
      body: section.title,
      sections: [section],
    });

    await settle();

    // Its title alone was the message: the app gets the link, not the title twice.
    expect(posted.at(-1)).toMatch(
      new RegExp(`^📍 Open deals: https?://[^/]+/chat/section/${sent.id}/part-1`),
    );
  });
});
