import { events } from '@erxes/core-db';
import { count, like } from 'drizzle-orm';
import { afterAll, beforeAll, expect, vi } from 'vite-plus/test';
import { discordGateway } from '~/modules/integrations/discordGateway';
import { adminDb } from './db';
import { fakeDiscord, fakeSocket } from './fakeDiscord';
import { urlOf } from './fakeGateway';
import { settle } from './settle';
import { useTwoOrgs } from './support';

export const BOT = { id: '900', username: 'erxes-bot' };

const DANA = { id: '42', username: 'dana', global_name: 'Dana' };

const published = async () => {
  const [row] = await adminDb()
    .select({ total: count() })
    .from(events)
    .where(like(events.type, 'app.discord.%'));

  return row?.total ?? 0;
};

export const useDiscordBridge = () => {
  const t = useTwoOrgs();
  const discord = fakeDiscord(BOT.id);
  const gateway = fakeSocket();
  let connectionId = '';

  const bridged = async (memberIds: string[], asksAs: string | null) => {
    const external = discord.channel();
    const channel = await t.owner().chat.create({ name: `discord-${external}`, memberIds });

    await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId,
      name: external,
      externalChannelId: external,
      asksAs,
    });
    await settle();

    return { channelId: channel.id, external };
  };

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('WebSocket', gateway.Socket);
    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) =>
      urlOf(input).startsWith(discord.api) ? discord.fetch(input, init) : realFetch(input, init),
    );

    connectionId = (
      await t.owner().integrations.connect({
        key: 'discord',
        name: 'Acme Discord',
        keys: { botToken: `${'a'.repeat(24)}.bbbbbb.${'c'.repeat(27)}` },
      })
    ).id;

    await bridged([], null);
    discordGateway.start();
    await vi.waitUntil(gateway.isOpen, { timeout: 30_000 });
  });

  afterAll(() => {
    discordGateway.stop();
    vi.unstubAllGlobals();
  });

  const arrive = async (type: string, data: Record<string, unknown>) => {
    const before = await published();

    gateway.dispatch(type, data);
    await expect.poll(published, { timeout: 30_000 }).toBeGreaterThan(before);
    await settle();
  };

  const say = async (
    where: string,
    content: string,
    extra: { mentions?: (typeof BOT)[]; replyTo?: string } = {},
  ) => {
    const id = discord.nextId();

    discord.messages.set(id, where);
    await arrive('MESSAGE_CREATE', {
      id,
      channel_id: where,
      guild_id: '1',
      content,
      author: DANA,
      mentions: extra.mentions ?? [],
      message_reference: extra.replyTo && { message_id: extra.replyTo, channel_id: where },
    });

    return id;
  };

  const messages = async (channelId: string) =>
    (await t.owner().chatMessages.list({ channelId })).data.filter(
      (message) => message.kind === 'message',
    );

  const idOf = async (channelId: string, body: string) =>
    (await messages(channelId)).find((message) => message.body === body)?.id ?? '';

  const replies = async (id: string) =>
    (await t.owner().chatMessages.thread({ id })).replies.map((reply) => reply.body);

  return { t, discord, gateway, bridged, arrive, say, messages, idOf, replies };
};
