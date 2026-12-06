import { afterAll, beforeAll } from 'vite-plus/test';
import { config } from '~/config';
import { fakeModel } from './fakeModel';
import type { useTwoOrgs } from './support';

const PLATFORM_TOKEN = 'erxes-io-platform-token-for-tests-0001';

const gatewayKey = async (orgId: string) => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(PLATFORM_TOKEN),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`erxes-ai:${orgId}`),
  );

  return `ai_${orgId}.${Buffer.from(signature).toString('base64url')}`;
};

export const useErxesGateway = (t: ReturnType<typeof useTwoOrgs>, models: string[]) => {
  const gateway: { current?: Awaited<ReturnType<typeof fakeModel>> } = {};

  beforeAll(async () => {
    const served = await fakeModel(await gatewayKey(t.ids.org));

    served.models(models);
    gateway.current = served;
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
