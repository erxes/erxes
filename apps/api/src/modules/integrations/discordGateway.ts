import { integrationSubscriptions, withOrg, withSystem } from '@erxes/core-db';
import { and, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { sha256 } from '~/lib/crypto';
import { logger } from '~/logger';
import type { AppEvent } from '@erxes/plugin-sdk/integrations';
import { publishReceived } from './appHooks.http';
import { HOOK_CHANNEL } from './apps';
import { discord } from './apps/discord';
import { keys } from './apps/discordApi';
import { connectionKeys, subscriptionState } from './subscriptionState';

const log = logger.child({ component: 'discord-gateway' });

const GATEWAY = 'wss://gateway.discord.gg/?v=10&encoding=json';

/** GUILDS, GUILD_MESSAGES and MESSAGE_CONTENT (a privileged intent the bot must have on). */
const INTENTS = (1 << 0) | (1 << 9) | (1 << 15);

/**
 * How often the sessions follow connections that start or stop listening: what a channel's
 * people write before the bot's session opens is not delivered, as Discord replays nothing.
 */
const REFRESH_MS = 15_000;

const Frame = z.object({
  op: z.number(),
  d: z.unknown(),
  s: z.number().nullable().optional(),
  t: z.string().nullable().optional(),
});

/** A person's message: not the bot's own, nor one of a webhook (erxes's posts come back as one). */
const Message = z.object({
  id: z.string(),
  channel_id: z.string(),
  guild_id: z.string().optional(),
  content: z.string(),
  webhook_id: z.undefined().optional(),
  author: z.object({
    id: z.string(),
    username: z.string(),
    global_name: z.string().nullable().optional(),
    avatar: z.string().nullable().optional(),
    bot: z.literal(false).optional(),
  }),
  mentions: z
    .array(
      z.object({
        id: z.string(),
        username: z.string(),
        global_name: z.string().nullable().optional(),
      }),
    )
    .default([]),
  attachments: z
    .array(
      z.object({
        url: z.string(),
        filename: z.string(),
        content_type: z.string().optional(),
        size: z.number(),
      }),
    )
    .default([]),
});

type Mentioned = z.output<typeof Message>['mentions'];

/** `<@123…>` as `@Name`: the people the message mentions, by the name Discord shows. */
const named = (content: string, mentions: Mentioned) =>
  content.replaceAll(/<@!?(\d+)>/g, (code, id: string) => {
    const person = mentions.find((mention) => mention.id === id);

    return person ? `@${person.global_name ?? person.username}` : code;
  });

const eventOf = (data: unknown): AppEvent | null => {
  const message = Message.safeParse(data).data;

  if (!message) return null;

  const { author } = message;

  return {
    id: message.id,
    type: 'message',
    payload: {
      channelId: message.channel_id,
      guildId: message.guild_id,
      messageId: message.id,
      text: named(message.content, message.mentions),
      // Discord's links to them expire within a day: whoever keeps them copies the bytes.
      attachments: message.attachments.map((file) => ({
        url: file.url,
        name: file.filename,
        contentType: file.content_type ?? 'application/octet-stream',
        size: file.size,
      })),
      userId: author.id,
      userName: author.global_name ?? author.username,
      avatarUrl: author.avatar
        ? `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.png`
        : undefined,
    },
  };
};

const jsonOf = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

interface Target {
  orgId: string;
  subscriptionId: string;
}

/** Publishes a message for each subscription the bot serves; another server may do so too. */
const publish = (targets: Target[], event: AppEvent) =>
  Promise.all(
    targets.map((target) =>
      withOrg(target.orgId, async (tx) => {
        const state = await subscriptionState(tx, target.subscriptionId);

        if (state) await publishReceived(tx, state, [event]);
      }).catch((error: unknown) => {
        log.error(
          { err: error, subscriptionId: target.subscriptionId },
          'discord gateway: message not published',
        );
      }),
    ),
  );

/** One bot's gateway session. */
class Session {
  targets: Target[] = [];
  private socket: WebSocket | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private sequence: number | null = null;
  private stopped = false;
  private attempt = 0;

  constructor(private readonly token: string) {}

  open() {
    const socket = new WebSocket(GATEWAY);

    this.socket = socket;
    socket.addEventListener('message', (event) => this.onFrame(String(event.data)));
    socket.addEventListener('close', (event) => this.onClose(event.code));
    socket.addEventListener('error', () => log.warn('discord gateway: connection error'));
  }

  private send(payload: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(payload));
  }

  private onFrame(raw: string) {
    const frame = Frame.safeParse(jsonOf(raw)).data;

    if (!frame) return;

    if (typeof frame.s === 'number') this.sequence = frame.s;

    if (frame.op === 10) this.hello(frame.d);
    else if (frame.op === 1) this.send({ op: 1, d: this.sequence });
    else if (frame.op === 7 || frame.op === 9) this.socket?.close(4000);
    else if (frame.op === 0 && frame.t === 'READY') this.attempt = 0;
    else if (frame.op === 0 && frame.t === 'MESSAGE_CREATE') {
      const event = eventOf(frame.d);

      if (event) void publish(this.targets, event);
    }
  }

  private hello(data: unknown) {
    const interval = z.object({ heartbeat_interval: z.number() }).safeParse(data).data;

    if (!interval) return;

    const beat = () => {
      this.send({ op: 1, d: this.sequence });
      this.heartbeat = setTimeout(beat, interval.heartbeat_interval);
      this.heartbeat.unref();
    };

    // Discord asks for the first beat at a random point of the first interval.
    this.heartbeat = setTimeout(beat, interval.heartbeat_interval * Math.random());
    this.heartbeat.unref();
    this.send({
      op: 2,
      d: {
        token: this.token,
        intents: INTENTS,
        properties: { os: 'linux', browser: 'erxes', device: 'erxes' },
      },
    });
  }

  private onClose(code: number) {
    if (this.heartbeat) clearTimeout(this.heartbeat);

    this.socket = null;

    if (this.stopped) return;

    // 4004: the token was refused; 4014: the Message Content intent is off. The next refresh
    // tries again once the connection's token changes.
    if (code === 4004 || code === 4014) {
      log.warn({ code }, 'discord gateway: the bot token or its intents were refused');

      return;
    }

    const delay = Math.min(60_000, 2000 * 2 ** this.attempt);

    this.attempt += 1;
    setTimeout(() => {
      if (!this.stopped) this.open();
    }, delay).unref();
  }

  close() {
    this.stopped = true;
    this.socket?.close(1000);
  }
}

/** Each Discord connection something listens on (a chat bridge, an automation), with its token. */
const loadTargets = async () => {
  const rows = await withSystem('discord gateway subscriptions', (tx) =>
    tx
      .select({
        orgId: integrationSubscriptions.orgId,
        subscriptionId: integrationSubscriptions.id,
        connectionId: integrationSubscriptions.connectionId,
      })
      .from(integrationSubscriptions)
      .where(
        and(
          eq(integrationSubscriptions.app, discord.key),
          eq(integrationSubscriptions.channel, HOOK_CHANNEL),
          eq(integrationSubscriptions.status, 'listening'),
          gt(sql`cardinality(${integrationSubscriptions.triggers})`, 0),
        ),
      ),
  );

  const loaded = await Promise.all(
    rows.map(async (row) => {
      try {
        const opened = await withOrg(row.orgId, (tx) =>
          connectionKeys(tx, discord, row.connectionId),
        );

        return { ...row, token: keys.parse(opened).botToken };
      } catch (error) {
        log.warn({ err: error, subscriptionId: row.subscriptionId }, 'discord gateway: skipped');

        return null;
      }
    }),
  );

  return loaded.flatMap((row) => (row ? [row] : []));
};

type Loaded = Awaited<ReturnType<typeof loadTargets>>[number];

/**
 * Keeps one gateway session per Discord bot that something listens on, following connections as
 * they start and stop listening. Every API server runs one; a message that arrives on two is
 * published once (the event's dedupe key).
 */
class DiscordGateway {
  private sessions = new Map<string, Session>();
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  start() {
    this.stopped = false;
    this.tick();
  }

  private tick() {
    this.refresh()
      .catch((error: unknown) => {
        log.error({ err: error }, 'discord gateway: refresh failed');
      })
      .finally(() => {
        if (this.stopped) return;

        this.timer = setTimeout(() => this.tick(), REFRESH_MS);
        this.timer.unref();
      });
  }

  private async refresh() {
    const groups = new Map<string, Loaded[]>();

    for (const target of await loadTargets()) {
      const key = sha256(target.token);

      groups.set(key, [...(groups.get(key) ?? []), target]);
    }

    for (const [key, session] of this.sessions)
      if (!groups.has(key)) {
        session.close();
        this.sessions.delete(key);
      }

    for (const [key, list] of groups) {
      const first = list[0];

      if (!first) continue;

      let session = this.sessions.get(key);

      if (!session) {
        session = new Session(first.token);
        this.sessions.set(key, session);
        session.open();
      }

      session.targets = list.map(({ orgId, subscriptionId }) => ({ orgId, subscriptionId }));
    }
  }

  stop() {
    this.stopped = true;

    if (this.timer) clearTimeout(this.timer);

    for (const session of this.sessions.values()) session.close();

    this.sessions.clear();
  }
}

export const discordGateway = new DiscordGateway();
