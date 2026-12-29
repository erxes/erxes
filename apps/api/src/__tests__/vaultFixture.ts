import type { AppFormValues } from '@erxes/core-contract/mcpApps';
import { afterAll, afterEach, beforeAll } from 'vite-plus/test';
import { config } from '~/config';
import { type FakeOneVault, fakeOneVault, VAULT_KEY } from './fakeOneVault';
import type { CoreClient, useTwoOrgs } from './support';

interface Options {
  scope?: 'org' | 'personal';
  formData?: AppFormValues;
  name?: string;
  reconnectId?: string;
}

/** Starts an OAuth app: its ticket, and the page the member signs in on. */
export const beginApp = async (api: CoreClient, slug: string, options: Options = {}) => {
  const step = await api.assistant.startAppConnect({ slug, ...options });

  if (step.kind !== 'oauth') throw new Error(`${slug} answered ${step.kind}`);

  return step;
};

export const completeApp = async (api: CoreClient, ticket: string) => {
  const done = await api.assistant.completeAppConnect({ ticket });

  if (done.status !== 'connected') throw new Error(`the sign-in is ${done.status}`);

  return done.server;
};

/** The app service for one test file, set up as erxes's own; each test starts with no connectors. */
export const useVault = (t: ReturnType<typeof useTwoOrgs>) => {
  const off = config.integrations.one;
  const held: { vault: FakeOneVault | null } = { vault: null };

  const vault = () => {
    if (!held.vault) throw new Error('the fake app service has not started');

    return held.vault;
  };

  beforeAll(async () => {
    held.vault = await fakeOneVault();
    config.integrations.one = { apiUrl: held.vault.url, apiKey: VAULT_KEY };
  });

  afterEach(async () => {
    vault().setDown(false);
    vault().setDeleteStatus(200);

    await Promise.all(
      [t.owner(), t.member(), t.other()].map(async (api) => {
        const { data } = await api.assistant.mcpServers({});

        await Promise.all(
          data
            .filter(({ editable }) => editable)
            .map(({ id }) => api.assistant.removeMcpServer({ id })),
        );
      }),
    );
  });

  afterAll(async () => {
    config.integrations.one = off;
    await held.vault?.close();
  });

  /** Connects an OAuth app all the way through. */
  const connect = async (api: CoreClient, slug: string, options?: Options) => {
    const { url, ticket } = await beginApp(api, slug, options);

    vault().answer(url, true);

    return completeApp(api, ticket);
  };

  return { vault, connect };
};
