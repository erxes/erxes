import { AI_USAGE_SOURCES } from '@erxes/core-db/assistantEnums';
import { afterAll, beforeAll } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { hmacSha256 } from '~/lib/crypto';
import { fakeModel } from './fakeModel';
import type { useTwoOrgs } from './support';

const PLATFORM_TOKEN = 'erxes-io-platform-token-for-tests-0001';

const GatewayActor = z.strictObject({
  u: z.string().min(1).max(128).optional(),
  e: z.string().min(1).max(254).optional(),
  n: z.string().min(1).max(120).optional(),
  s: z.enum(AI_USAGE_SOURCES).optional(),
  a: z.string().min(1).max(128).optional(),
  an: z.string().min(1).max(80).optional(),
});

type GatewayActor = z.infer<typeof GatewayActor>;

const signed = (message: string) => hmacSha256(PLATFORM_TOKEN, message, 'base64url');

const verified = (orgId: string, authorization: string | undefined) => {
  const [org, ...rest] = authorization?.match(/^Bearer ai_(.+)$/)?.[1]?.split('.') ?? [];

  if (org !== orgId) return undefined;

  const [first, second] = rest;

  if (rest.length === 1 && first === signed(`erxes-ai:${orgId}`)) return { actor: null };

  if (rest.length !== 2 || !first || second !== signed(`erxes-ai:${orgId}.${first}`)) {
    return undefined;
  }

  const actor = GatewayActor.safeParse(
    JSON.parse(Buffer.from(first, 'base64url').toString('utf8')),
  ).data;

  return actor ? { actor } : undefined;
};

type Gateway = Awaited<ReturnType<typeof fakeModel>> & {
  actors: (GatewayActor | null)[];
  lastActor: () => GatewayActor | null | undefined;
};

export const useErxesGateway = (t: ReturnType<typeof useTwoOrgs>, models: string[]) => {
  const gateway: { current?: Gateway } = {};

  beforeAll(async () => {
    const actors: (GatewayActor | null)[] = [];

    const served = await fakeModel((authorization) => {
      const accepted = verified(t.ids.org, authorization);

      if (accepted) actors.push(accepted.actor);

      return accepted !== undefined;
    });

    served.models(models);
    gateway.current = { ...served, actors, lastActor: () => actors.at(-1) };
    Object.assign(config.assistant.endpoints, { erxes: served.url });
    Object.assign(config.saas, { enabled: true, platformToken: PLATFORM_TOKEN });
  });

  afterAll(async () => {
    Object.assign(config.saas, { enabled: false, platformToken: undefined });
    await gateway.current?.close();
  });

  return () => {
    if (!gateway.current) throw new Error('The erxes AI gateway starts in beforeAll');

    return gateway.current;
  };
};
