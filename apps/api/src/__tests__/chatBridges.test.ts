import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/** What the other app's incoming webhook receives. */
const Posted = z.object({ text: z.string(), username: z.string() });

const pathOf = (inboundUrl: string) => new URL(inboundUrl).pathname;

describe('chat bridges', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let app: Server;
  let appUrl = '';
  let answer = 200;
  const posted: z.infer<typeof Posted>[] = [];

  beforeAll(async () => {
    app = createServer((req, res) => {
      let body = '';

      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        posted.push(Posted.parse(JSON.parse(body)));
        res.statusCode = answer;
        res.end(answer === 200 ? 'ok' : 'nope');
      });
    }).listen(0);
    await once(app, 'listening');

    const address = app.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    appUrl = `http://127.0.0.1:${address.port}/incoming`;
  });

  afterAll(() => app.close());

  it('carries messages both ways and never echoes one back to its app', async () => {
    const channel = await t.owner().chat.create({ name: 'support' });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      provider: 'webhook',
      name: 'Mattermost',
      secret: appUrl,
    });

    expect(bridge).toMatchObject({ status: 'active', hasSecret: true, direction: 'both' });
    expect(bridge.inboundUrl).toContain(`/core/v1/chat/hooks/${bridge.id}/`);

    await t.owner().chatMessages.send({ channelId: channel.id, body: 'Morning, team' });
    await settle();

    expect(posted.at(-1)).toMatchObject({ text: 'Morning, team' });

    const before = posted.length;

    const incoming = await fetch(t.url(pathOf(bridge.inboundUrl)), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hi from Mattermost', username: 'dana', id: 'mm-1' }),
    });

    expect(incoming.status).toBe(200);

    // The app retries: the message arrives once.
    await fetch(t.url(pathOf(bridge.inboundUrl)), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hi from Mattermost', username: 'dana', id: 'mm-1' }),
    });
    await settle();

    const page = await t.owner().chatMessages.list({ channelId: channel.id });
    const bridged = page.data.filter((message) => message.source === 'webhook');

    expect(bridged).toMatchObject([
      { body: 'Hi from Mattermost', author: { name: 'dana' }, userId: null },
    ]);
    expect(posted.length).toBe(before);
  });

  it('refuses a wrong address and keeps tokens to the channel admins', async () => {
    const channel = await t.owner().chat.create({ name: 'ops', memberIds: [t.ids.member] });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      provider: 'webhook',
      name: 'Inbound only',
      direction: 'inbound',
    });

    const wrong = await fetch(t.url(`/core/v1/chat/hooks/${bridge.id}/${'x'.repeat(32)}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'sneaky' }),
    });

    expect(wrong.status).toBe(404);

    await expect(t.member().chatBridges.list({ channelId: channel.id })).rejects.toMatchObject({
      status: 403,
    });
    await expect(t.member().chatBridges.remove({ id: bridge.id })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('marks a bridge failing when its app refuses', async () => {
    answer = 500;

    const channel = await t.owner().chat.create({ name: 'flaky' });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      provider: 'webhook',
      name: 'Flaky app',
      secret: appUrl,
    });

    await t.owner().chatMessages.send({ channelId: channel.id, body: 'Is anyone there?' });
    await settle();

    const { data } = await t.owner().chatBridges.list({ channelId: channel.id });

    const failing = data.find((row) => row.id === bridge.id);

    expect(failing?.status).toBe('failing');
    expect(failing?.lastError).toContain('500');

    answer = 200;
  });
});
