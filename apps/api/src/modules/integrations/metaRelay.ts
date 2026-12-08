import { gatewayHttp, json, parse } from '@erxes/plugin-sdk/integrations';
import { z } from 'zod';
import { config } from '~/config';

const NAME = 'The Meta relay';

const RELAYED = new Set(['facebook']);

const RELAY_STATE = /^v1\.[\w-]+\./;

const Install = z.object({ id: z.string().regex(/^[\w-]+$/) });

export const metaRelayFor = (key: string) => {
  const relay = config.integrations.metaRelay;

  if (!relay || !RELAYED.has(key)) return null;

  return {
    redirectUrl: `${relay.url}/service/${key}/authorize-redirector`,
    async register(callbackUrl: string) {
      const text = await gatewayHttp(
        NAME,
        relay.url,
        {},
      )('/v1/installs/me', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${relay.key}` },
        body: json({ callbackUrl }),
      });

      return parse(NAME, Install, text, 'an unreadable install answer').id;
    },
  };
};

export const withoutRelayPrefix = (state: string) => state.replace(RELAY_STATE, '');
