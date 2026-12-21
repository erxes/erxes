import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { config } from '~/config';
import { useTestDatabase } from './db';
import { fakeGateway, urlOf } from './fakeGateway';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { settle } from './settle';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-bridge-artifact-tests';
const TABLE = 'Month,Revenue\nMay,9';

const discordApi = fakeGateway([
  ['GET /users/@me', { id: '900', username: 'erxes-bot' }],
  ['GET /channels/555/webhooks', []],
  ['POST /channels/555/webhooks', { id: '77', name: 'erxes', token: 'hook-token' }],
  ['GET /channels/555', { id: '555', name: 'general' }],
  ['POST /webhooks/77/hook-token', { id: '1' }],
]);

const forms: FormData[] = [];

describe('files an AI employee makes, over a Discord bridge', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
      if (!urlOf(input).startsWith('https://discord.com/api/')) return realFetch(input, init);

      if (init?.body instanceof FormData) forms.push(init.body);

      return discordApi.fetch(input, init);
    });

    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await model.close();
  });

  it('attaches the table to the answer it posts', async () => {
    model.script(
      inSteps(
        {
          tools: [
            {
              tool: 'createArtifact',
              input: { format: 'csv', title: 'Revenue by month', content: TABLE },
            },
          ],
        },
        { text: 'Here is the revenue.' },
      ),
    );

    const agent = await teamAgent(t.owner(), 'Ops desk');

    const connection = await t.owner().integrations.connect({
      key: 'discord',
      name: 'Acme Discord',
      keys: { botToken: `${'a'.repeat(24)}.bbbbbb.${'c'.repeat(27)}` },
    });

    const channel = await t.owner().chat.create({ name: 'finance', memberIds: [agent.userId] });

    await t.owner().chatBridges.create({
      channelId: channel.id,
      connectionId: connection.id,
      name: '#general in Discord',
      externalChannelId: '555',
      direction: 'outbound',
    });

    await t.owner().chatMessages.send({
      channelId: channel.id,
      body: '@Ops desk revenue please',
      mentions: [agent.userId],
    });
    await settle();

    const files = forms.flatMap((form) => form.getAll('files[0]'));

    expect(files).toHaveLength(1);

    const [file] = files;

    expect(file instanceof File && [file.name, file.type, await file.text()]).toEqual([
      'Revenue-by-month.csv',
      'text/csv',
      TABLE,
    ]);
  });
});
