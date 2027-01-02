import { afterAll, beforeAll } from 'vite-plus/test';
import { config } from '~/config';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';

export type Call = { procedure: string; input: Record<string, unknown>; title?: string };

/** Two organisations, and chats whose assistant makes the API calls a test names. */
export const useChangesChat = (key: string) => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(key);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), key);
  });

  afterAll(() => model.close());

  return {
    t,
    model: () => model,

    /** The assistant makes the calls one after the other, then answers. */
    askFor: (calls: Call[], api: CoreClient = t.owner(), threadId?: string) => {
      model.script(inSteps(...calls.map((input) => ({ tool: 'callApi', input }))));

      return chat(api, { threadId, message: userMessage('Please'), model: 'kimi-k3' });
    },

    changesOf: async (threadId: string, api: CoreClient = t.owner()) =>
      (await api.assistant.changes({ id: threadId })).data,

    newTag: (name: string) => t.owner().tags.create({ type: 'customer', name }),
  };
};
