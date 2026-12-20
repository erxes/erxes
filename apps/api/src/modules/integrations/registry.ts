import { MODEL_PROVIDERS, INTEGRATIONS as PACKAGED } from '@erxes/integrations/server';
import { fail, notFound } from '~/http/errors';
import { offers, platformManaged } from '~/modules/assistant/providers';
import { facebook } from './apps/facebook';
import { github } from './apps/github';
import { googleSheets } from './apps/googleSheets';
import { discord } from './apps/discord';
import { slack } from './apps/slack';
import { telegram } from './apps/telegram';
import { webhookApp } from './apps/webhookApp';
import type { ClientOptions, Integration } from './define';
import { golomtBank, khanbankBank, tdbBank } from './banks';
import { ebarimt } from './ebarimt';
import { golomt } from './gateways/golomt';
import { hipay } from './gateways/hipay';
import { monpay } from './gateways/monpay';
import { paypal } from './gateways/paypal';
import { pocket } from './gateways/pocket';
import { quickqr } from './gateways/quickqr';
import { socialpay } from './gateways/socialpay';
import { storepay } from './gateways/storepay';
import { tdb } from './gateways/tdb';
import { test } from './gateways/test';
import { toki } from './gateways/toki';
import { golomtTransfer, khanbankTransfer, tdbTransfer } from './gateways/transfers';
import { wechatpay } from './gateways/wechatpay';
import { MAIL_INTEGRATIONS } from './mail';
import { msdynamics } from './msdynamics';
import { TERMINAL_INTEGRATIONS } from './terminals';

export const INTEGRATIONS: readonly Integration[] = [
  ebarimt,
  ...PACKAGED,
  ...MAIL_INTEGRATIONS,
  quickqr,
  socialpay,
  monpay,
  storepay,
  pocket,
  toki,
  golomt,
  tdb,
  khanbankTransfer,
  tdbTransfer,
  golomtTransfer,
  hipay,
  paypal,
  wechatpay,
  ...TERMINAL_INTEGRATIONS,
  msdynamics,
  github,
  telegram,
  slack,
  discord,
  webhookApp,
  googleSheets,
  facebook,
  test,
  khanbankBank,
  golomtBank,
  tdbBank,
];

const BY_KEY = new Map(INTEGRATIONS.map((integration) => [integration.key, integration]));

const integrationOf = (key: string) => {
  const integration = BY_KEY.get(key);

  if (!integration) throw notFound('Integration');

  return integration;
};

/** Shown and connectable here: not an own-key AI provider this deployment doesn't offer. */
export const offeredHere = (integration: Pick<Integration, 'key'>) =>
  !Object.hasOwn(MODEL_PROVIDERS, integration.key) || offers(integration.key);

export const ensureOffered = (integration: Pick<Integration, 'key' | 'name'>) => {
  if (!offeredHere(integration))
    throw fail(
      'NOT_IN_PLAN',
      `${integration.name} keys come with self-hosted erxes; this workspace runs on ${MODEL_PROVIDERS.erxes.name}`,
    );
};

/** Erxes AI on SaaS: offered and listed, but the platform holds its key. */
export const managedHere = (integration: Pick<Integration, 'key'>) =>
  platformManaged(integration.key);

export const keyedOf = (key: string) => {
  const integration = integrationOf(key);

  if (managedHere(integration))
    throw fail(
      'NOT_FOUND',
      `${integration.name} comes with this workspace: it has no key to connect`,
    );

  if (!integration.keys) throw fail('NOT_FOUND', `${integration.name} is set up on its own page`);

  return integration;
};

export const PAYMENT_KEYS = INTEGRATIONS.flatMap((integration) =>
  integration.payments ? [integration.key] : [],
);

/** The integrations that send the organisation's texts (CallPro, Twilio). */
export const SMS_KEYS = INTEGRATIONS.flatMap((integration) =>
  integration.smsSending ? [integration.key] : [],
);

export const gatewayOf = (key: string) => {
  const integration = integrationOf(key);

  if (!integration.payments) throw new Error(`${key} is not a payment gateway`);

  return { ...integration, payments: integration.payments };
};

export const openGateway = (key: string, keys: unknown, options: ClientOptions = {}) => {
  const gateway = gatewayOf(key);

  return { payments: gateway.payments, client: gateway.client(gateway.keys.parse(keys), options) };
};
