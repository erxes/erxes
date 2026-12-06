import type { ConversationView } from '@earendil-works/pi-durable';
import { z } from 'zod';
import { customProviders } from '~/envFields';

export const POOL_KEY = 'pool-key-for-locked-tests-0001';

const LEAKS = [/gpt-6/i, /openai/i, /codex/i, /resp_secret/, /enc_sig/, /pool/i, /127\.0\.0\.1/];

export const leaksIn = (value: unknown) => {
  const text = JSON.stringify(value);

  return LEAKS.filter((pattern) => pattern.test(text)).map(String);
};

export const locked = (baseUrl: string, changes: Record<string, unknown> = {}) =>
  customProviders.parse(
    JSON.stringify([
      {
        id: 'pool',
        name: 'Pool',
        baseUrl,
        apiKey: POOL_KEY,
        api: 'openai-responses',
        defaultModel: 'gpt-6-luna',
        modelLabel: 'Erxes AI',
        discoverModels: false,
        exclusive: true,
        ...changes,
      },
    ]),
  );

export const Live = z.looseObject({
  run: z.unknown().optional(),
  runFailure: z.unknown().optional(),
});

export const settled = (view: ConversationView) => {
  const live = Live.safeParse(view.docs['pi.live']).data;

  return (
    live?.run === undefined &&
    view.entries.flatMap((entry) => entry.model ?? []).at(-1)?.role === 'assistant'
  );
};
