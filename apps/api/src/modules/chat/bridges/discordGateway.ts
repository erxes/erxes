import { chatBridges, withOrg, withSystem } from '@erxes/core-db';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { sha256 } from '~/lib/crypto';
import { logger } from '~/logger';
import { readSecret } from '~/modules/secrets/vault';
import { discordIncoming, receiveBridged } from './inbound';
import { jsonOf } from './providers';

const log = logger.child({ component: 'discord-gateway' });

const GATEWAY = 'wss://gateway.discord.gg/?v=10&encoding=json';

/** GUILDS, GUILD_MESSAGES and MESSAGE_CONTENT (a privileged intent the bot must have on). */
const INTENTS = (1 << 0) | (1 << 9) | (1 << 15);

/** How often the sessions follow bridges added, changed or removed. */
const REFRESH_MS = 60_000;

const Frame = z.object({
  op: z.number(),
  d: z.unknown(),
  s: z.number().nullable().optional(),
  t: z.string().nullable().optional(),
});

interface Target {
  orgId: string;
  bridgeId: string;
  externalChannelId: string;
}

/** One bot's gateway session, delivering the bridged channels' messages. */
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
    else if (frame.op === 0 && frame.t === 'MESSAGE_CREATE') this.deliver(frame.d);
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

  private deliver(data: unknown) {
    const found = discordIncoming(data);

    if (!found) return;

    for (const target of this.targets.filter((one) => one.externalChannelId === found.channelId))
      receiveBridged(target.orgId, target.bridgeId, 'discord', found.incoming).catch(
        (error: unknown) => {
          log.error(
            { err: error, bridgeId: target.bridgeId },
            'discord gateway: message not saved',
          );
        },
      );
  }

  private onClose(code: number) {
    if (this.heartbeat) clearTimeout(this.heartbeat);

    this.socket = null;

    if (this.stopped) return;

    // 4004: the token was refused; the next refresh tries again if it changes.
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

/** Each active inbound Discord bridge, with its bot token opened. */
const loadTargets = async () => {
  const bridges = await withSystem('discord gateway bridges', (tx) =>
    tx
      .select()
      .from(chatBridges)
      .where(
        and(
          eq(chatBridges.provider, 'discord'),
          ne(chatBridges.status, 'paused'),
          ne(chatBridges.direction, 'outbound'),
          isNotNull(chatBridges.inboundSecretId),
          isNotNull(chatBridges.externalChannelId),
        ),
      ),
  );

  return Promise.all(
    bridges.map(async (bridge) => ({
      orgId: bridge.orgId,
      bridgeId: bridge.id,
      externalChannelId: bridge.externalChannelId ?? '',
      token: await withOrg(bridge.orgId, (tx) => readSecret(tx, bridge.inboundSecretId ?? '')),
    })),
  );
};

type Loaded = Awaited<ReturnType<typeof loadTargets>>[number];

const byToken = (targets: Loaded[]) => {
  const groups = new Map<string, Loaded[]>();

  for (const target of targets) {
    const key = sha256(target.token);

    groups.set(key, [...(groups.get(key) ?? []), target]);
  }

  return groups;
};

/**
 * Keeps one gateway session per Discord bot whose token an inbound bridge holds, and follows
 * the bridges as they change. Every API server runs one; a message that arrives on two is saved
 * once (`core_chat_messages_external_key`).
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
    const groups = byToken(await loadTargets());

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

      session.targets = list;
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
