import type { AssistantProvider } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { type ConnectedProvider, connectedProviders } from './connectedProviders';
import { isModelSelectionLocked } from './locked';
import { defaultModelOf, noConnection, offers, providerLabel, unreadableKey } from './providers';
import { getSettings } from './settings.service';

const usable = (connected: ConnectedProvider | undefined) => {
  if (!connected) throw fail('ASSISTANT_NO_CONNECTION', noConnection());

  if (!connected.key) throw fail('ASSISTANT_KEY_UNREADABLE', unreadableKey(connected.provider));

  return connected.key;
};

type Asked = { provider?: AssistantProvider | undefined; model?: string | undefined };

/**
 * The connection and model a run asks for, else the organisation's default provider and model;
 * no connection when that provider isn't connected. A provider this deployment doesn't offer,
 * with its model, counts as not asked.
 */
export const chosenModel = async (client: Db, asked: Asked = {}) => {
  const connected = await connectedProviders(client);
  const settings = await getSettings(client);

  const offered =
    isModelSelectionLocked() || (asked.provider && !offers(asked.provider)) ? {} : asked;

  const byDefault = connected.find((entry) => entry.provider === settings.defaultProvider);
  const provider = offered.provider ?? (byDefault ?? connected[0])?.provider;

  const fallback =
    provider && provider === settings.defaultProvider && settings.defaultModel
      ? settings.defaultModel
      : provider && defaultModelOf(provider);

  return {
    connection: connected.find((entry) => entry.provider === provider),
    model: offered.model ?? fallback,
  };
};

export const modelKey = async (client: Db, asked: Asked = {}) => {
  const { connection, model } = await chosenModel(client, asked);
  const key = usable(connection);
  const picked = model ?? defaultModelOf(key.provider);

  if (!picked) {
    throw fail(
      'ASSISTANT_NO_CONNECTION',
      `Pick a ${providerLabel(key.provider)} model in Settings › Assistant`,
    );
  }

  return { ...key, model: picked };
};

export const pickedModelKey = async (client: Db, asked: Asked) => {
  if (asked.provider && !offers(asked.provider)) {
    throw fail(
      'ASSISTANT_NO_CONNECTION',
      `${providerLabel(asked.provider)} is not offered on this server. Pick another model.`,
    );
  }

  return modelKey(client, asked);
};
