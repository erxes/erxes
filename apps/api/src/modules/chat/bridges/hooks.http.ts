import { chatBridges, withOrg, withSystem } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import express, { type Request, type RequestHandler, Router } from 'express';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { SANDBOXED_ANSWER } from '~/http/forwarded';
import { hmacSha256, safeEqual, sha256 } from '~/lib/crypto';
import { requestOutbound } from '~/lib/outbound';
import { readSecret } from '~/modules/secrets/vault';
import {
  type Incoming,
  receiveBridged,
  SlackEvent,
  slackMessageOf,
  telegramIncoming,
  webhookIncoming,
} from './inbound';
import { jsonOf } from './providers';

const MAX_HOOK_BYTES = '256kb';

/** Slack signs each request; one older than this is a replay. */
const SLACK_MAX_AGE_SECONDS = 300;

const Params = z.object({ id: z.string().min(1).max(64), token: z.string().min(20).max(128) });

const noHook = () => fail('NOT_FOUND', 'No such bridge');

/** The bridge the address names, when its token matches. */
const bridgeOf = async (req: Request) => {
  const params = Params.safeParse(req.params);

  if (!params.success) throw noHook();

  const [bridge] = await withSystem('chat bridge lookup', (tx) =>
    tx.select().from(chatBridges).where(eq(chatBridges.id, params.data.id)).limit(1),
  );

  if (!bridge || !safeEqual(bridge.inboundTokenHash, sha256(params.data.token))) throw noHook();

  return bridge;
};

type Bridge = Awaited<ReturnType<typeof bridgeOf>>;

const rawOf = (req: Request) => (Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '');

const bodyOf = (req: Request, raw: string): unknown =>
  (req.headers['content-type'] ?? '').includes('x-www-form-urlencoded')
    ? Object.fromEntries(new URLSearchParams(raw))
    : jsonOf(raw);

const secretsOf = (bridge: Bridge) =>
  withOrg(bridge.orgId, async (tx) => ({
    secret: bridge.secretId ? await readSecret(tx, bridge.secretId) : null,
    inbound: bridge.inboundSecretId ? await readSecret(tx, bridge.inboundSecretId) : null,
  }));

const slackSigned = (req: Request, raw: string, signingSecret: string | null) => {
  const timestamp = String(req.headers['x-slack-request-timestamp'] ?? '');
  const signature = String(req.headers['x-slack-signature'] ?? '');
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));

  if (!signingSecret || !timestamp || !(age <= SLACK_MAX_AGE_SECONDS)) return false;

  return safeEqual(signature, `v0=${hmacSha256(signingSecret, `v0:${timestamp}:${raw}`, 'hex')}`);
};

const SlackUser = z.object({
  ok: z.literal(true),
  user: z.object({
    real_name: z.string().optional(),
    name: z.string(),
    profile: z.object({ display_name: z.string().optional(), image_72: z.string().optional() }),
  }),
});

/** Who wrote a Slack message (`users:read`); the id when Slack won't say. */
const slackAuthor = async (token: string | null, userId: string) => {
  if (!token) return { name: userId };

  const answer = await requestOutbound(
    `https://slack.com/api/users.info?user=${encodeURIComponent(userId)}`,
    {
      method: 'GET',
      body: '',
      headers: { Authorization: `Bearer ${token}` },
      maxBytes: 64 * 1024,
    },
  ).catch(() => null);

  const parsed = answer ? SlackUser.safeParse(jsonOf(answer.body.toString('utf8'))).data : null;

  if (!parsed) return { name: userId };

  const { user } = parsed;

  return {
    name: user.profile.display_name || user.real_name || user.name,
    ...(user.profile.image_72 ? { avatarUrl: user.profile.image_72 } : {}),
  };
};

/** Slack: answers the URL check, or brings in a person's message from the bridged channel. */
const fromSlack = async (req: Request, bridge: Bridge, raw: string) => {
  const keys = await secretsOf(bridge);

  if (!slackSigned(req, raw, keys.inbound))
    throw fail('INVALID_SIGNATURE', 'The signature does not match');

  const event = SlackEvent.safeParse(bodyOf(req, raw)).data;

  if (!event) return { reply: { ok: true } };

  if (event.type === 'url_verification') return { reply: { challenge: event.challenge } };

  const message = slackMessageOf(event.event);

  if (!message || message.channel !== bridge.externalChannelId) return { reply: { ok: true } };

  const incoming: Incoming = {
    externalId: message.client_msg_id ?? message.ts,
    text: message.text,
    author: await slackAuthor(keys.secret, message.user),
  };

  return { incoming, reply: { ok: true } };
};

const incomingOf = async (req: Request, bridge: Bridge) => {
  const raw = rawOf(req);

  if (bridge.provider === 'slack') return fromSlack(req, bridge, raw);

  if (bridge.provider === 'telegram')
    return {
      incoming: telegramIncoming(bodyOf(req, raw), bridge.externalChannelId),
      reply: { ok: true },
    };

  if (bridge.provider === 'webhook')
    return {
      incoming: webhookIncoming(
        bodyOf(req, raw),
        String(req.headers['x-request-id'] ?? `${Date.now()}`),
      ),
      reply: { ok: true },
    };

  // Discord's messages come in over its gateway.
  throw noHook();
};

const receive: RequestHandler = async (req, res) => {
  const bridge = await bridgeOf(req);
  const { incoming, reply } = await incomingOf(req, bridge);

  if (incoming) await receiveBridged(bridge.orgId, bridge.id, bridge.provider, incoming);

  res.set(SANDBOXED_ANSWER).json(reply);
};

/** Where bridged apps post their channels' messages: the address's token is the key. */
export const chatHooksRouter = (limits: RequestHandler[]) =>
  Router().post(
    '/chat/hooks/:id/:token',
    ...limits,
    express.raw({ type: () => true, limit: MAX_HOOK_BYTES }),
    receive,
  );
