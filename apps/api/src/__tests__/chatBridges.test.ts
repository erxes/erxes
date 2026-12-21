import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

/** What the other app's incoming webhook receives. */
const Posted = z.object({ text: z.string(), username: z.string() });

const pathOf = (inboundUrl: string | null) => new URL(inboundUrl ?? '').pathname;

describe('chat bridges through Settings › Integrations', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let app: Server;
  let appUrl = '';
  let answer = 200;
  let connectionId = '';
  const posted: z.infer<typeof Posted>[] = [];

  const postIn = (inboundUrl: string | null, body: Record<string, unknown>) =>
    fetch(t.url(pathOf(inboundUrl)), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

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

    connectionId = (
      await t.owner().integrations.connect({
        key: 'webhook',
        name: 'Mattermost',
        keys: { outgoingUrl: appUrl },
      })
    ).id;
  });

  afterAll(() => app.close());

  it('offers the organisation’s connections, to its own members only', async () => {
    expect((await t.member().chatBridges.connections()).data).toEqual([
      { id: connectionId, provider: 'webhook', name: 'Mattermost' },
    ]);
    expect((await t.other().chatBridges.connections()).data).toEqual([]);
  });

  it('carries messages both ways through the connection, and never echoes one back', async () => {
    const channel = await t.owner().chat.create({ name: 'support' });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId,
      name: 'Mattermost',
    });

    expect(bridge).toMatchObject({
      provider: 'webhook',
      connectionName: 'Mattermost',
      channelName: 'support',
      status: 'active',
      direction: 'both',
    });
    expect(bridge.inboundUrl).toContain('/core/v1/integrations/hooks/');

    await settle();

    const listed = (await t.owner().chatBridges.list({ channelId: channel.id })).data;

    expect(listed).toMatchObject([{ id: bridge.id, inboundStatus: 'listening' }]);

    await t.owner().chatMessages.send({ channelId: channel.id, body: 'Morning, team' });
    await settle();

    expect(posted.at(-1)).toMatchObject({ text: 'Morning, team' });

    const before = posted.length;
    const said = { text: 'Hi from Mattermost', username: 'dana', id: 'mm-1' };

    expect((await postIn(bridge.inboundUrl, said)).status).toBe(200);
    // The app retries: the message arrives once.
    await postIn(bridge.inboundUrl, said);
    await settle();

    const page = await t.owner().chatMessages.list({ channelId: channel.id });

    expect(page.data.filter((message) => message.source === 'webhook')).toMatchObject([
      { body: 'Hi from Mattermost', author: { name: 'dana' }, userId: null },
    ]);
    expect(posted.length).toBe(before);

    // The connection now names the channel among what uses it, and can't go while it does.
    const { data } = await t.owner().integrations.connections({ key: 'webhook' });

    expect(data.find((row) => row.id === connectionId)?.usedBy).toContain('Chat #support');
    await expect(
      t.owner().integrations.remove({ key: 'webhook', id: connectionId }),
    ).rejects.toMatchObject({ status: 409, code: 'CONNECTION_IN_USE' });

    // Gone, the bridge lets go of the connection's address.
    await t.owner().chatBridges.remove({ id: bridge.id });
    await settle();

    expect((await t.owner().integrations.subscriptions({ key: 'webhook' })).data).toEqual([]);
  });

  it('keeps bridges to the channel’s admins and the overview to chat.manage', async () => {
    const channel = await t.owner().chat.create({ name: 'ops', memberIds: [t.ids.member] });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId,
      name: 'Inbound only',
      direction: 'inbound',
    });

    await expect(t.member().chatBridges.list({ channelId: channel.id })).rejects.toMatchObject({
      status: 403,
    });
    await expect(t.member().chatBridges.remove({ id: bridge.id })).rejects.toMatchObject({
      status: 403,
    });
    await expect(t.member().chatBridges.overview()).rejects.toMatchObject({ status: 403 });
    expect((await t.owner().chatBridges.overview()).data.map((row) => row.id)).toContain(bridge.id);
  });

  it('answers as a person in the channel, or not at all', async () => {
    const agent = await teamAgent(t.owner(), 'Ops desk');

    const channel = await t
      .owner()
      .chat.create({ name: 'asks', memberIds: [t.ids.member, agent.userId] });

    const outsider = await t.owner().chat.create({ name: 'asks-outside' });

    const make = (channelId: string, asksAs: string | null) =>
      t.owner().chatBridges.create({ channelId, connectionId, name: 'Asks', asksAs });

    const bridge = await make(channel.id, t.ids.member);

    expect(bridge.asksAs).toBe(t.ids.member);

    await Promise.all(
      [
        make(channel.id, agent.userId),
        make(outsider.id, t.ids.member),
        t.owner().chatBridges.update({ id: bridge.id, asksAs: agent.userId }),
        t.owner().chatBridges.update({ id: bridge.id, asksAs: t.ids.disabled }),
      ].map((refused) =>
        expect(refused).rejects.toMatchObject({ status: 400, code: 'INVALID_INPUT' }),
      ),
    );

    expect(await t.owner().chatBridges.update({ id: bridge.id, asksAs: null })).toMatchObject({
      asksAs: null,
    });
    expect(
      await t.owner().chatBridges.update({ id: bridge.id, asksAs: t.ids.owner }),
    ).toMatchObject({ asksAs: t.ids.owner });
  });

  it('marks a bridge failing when its app refuses, and lists it first', async () => {
    answer = 500;

    const channel = await t.owner().chat.create({ name: 'flaky' });

    const bridge = await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId,
      name: 'Flaky app',
      direction: 'outbound',
    });

    expect(bridge.inboundUrl).toBeNull();

    await t.owner().chatMessages.send({ channelId: channel.id, body: 'Is anyone there?' });
    await settle();

    const failing = (await t.owner().chatBridges.overview()).data[0];

    expect(failing).toMatchObject({ id: bridge.id, status: 'failing' });
    expect(failing?.lastError).toContain('500');

    answer = 200;
    await t.owner().chatBridges.test({ id: bridge.id });
  });

  it('refuses a connection of another organisation', async () => {
    const theirs = await t.other().integrations.connect({
      key: 'webhook',
      name: 'Theirs',
      keys: { outgoingUrl: appUrl },
    });

    const channel = await t.owner().chat.create({ name: 'nope' });

    await expect(
      t.owner().chatBridges.create({ channelId: channel.id, connectionId: theirs.id, name: 'X' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
