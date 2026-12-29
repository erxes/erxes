import { mcpServers } from '@erxes/core-db';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { BEARER, type FakeMcp, fakeMcp } from './fakeMcp';
import { connectProvider, fakeModel, lastToolResult, type Script } from './fakeModel';
import { useTwoOrgs } from './support';
import { useVault } from './vaultFixture';

const KEY = 'fake-kimi-key-for-connect-0004';

const Connectable = z.strictObject({
  integrations: z.array(
    z.strictObject({
      key: z.string(),
      name: z.string(),
      summary: z.string(),
      category: z.string(),
      scopes: z.array(z.string()),
      auth: z.string(),
      connectable: z.boolean(),
      connected: z.boolean(),
    }),
  ),
  mcpServers: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      url: z.string(),
      scope: z.string(),
      auth: z.string(),
      status: z.string(),
      toolsCount: z.number(),
    }),
  ),
  apps: z.array(
    z.strictObject({ key: z.string(), name: z.string(), connected: z.array(z.string()) }),
  ),
});

const callThen =
  (tool: string, input: Record<string, unknown>): Script =>
  (request) =>
    lastToolResult(request) === null ? { tool, input } : { text: 'Done.' };

describe('assistant: what the member can connect', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { connect } = useVault(t);
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let mcp: FakeMcp;

  const ask = (text: string) => chat(t.owner(), { message: userMessage(text), model: 'kimi-k3' });

  beforeAll(async () => {
    model = await fakeModel(KEY);
    mcp = await fakeMcp();
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(async () => {
    await model.close();
    await mcp.close();
  });

  it('lists apps and MCP servers with their state, and no key, token or sign-in secret', async () => {
    const server = await t.owner().assistant.addMcpServer({
      url: mcp.url('/bearer/mcp'),
      name: 'Notes',
      auth: 'bearer',
      bearerToken: BEARER,
    });

    model.script(callThen('listConnectable', {}));
    await ask('What can I connect?');

    const sent = model.lastToolResult() ?? '';
    const listed = Connectable.parse(JSON.parse(sent));

    expect(listed.mcpServers).toEqual([
      {
        id: server.id,
        name: 'Notes',
        url: mcp.url('/bearer/mcp'),
        scope: 'personal',
        auth: 'bearer',
        status: 'active',
        toolsCount: 2,
      },
    ]);
    expect(listed.integrations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'kimi', auth: 'keys', connectable: true, connected: true }),
        expect.objectContaining({ key: 'openai', auth: 'keys', connected: false }),
        expect.objectContaining({
          key: 'erxes',
          name: 'erxes AI',
          category: 'ai',
          auth: 'keys',
          connectable: true,
          connected: false,
        }),
      ]),
    );
    expect(sent).not.toContain(BEARER);
    expect(sent).not.toContain(KEY);
    expect(listed.apps).toEqual(
      expect.arrayContaining([
        { key: 'gmail', name: 'Gmail', connected: [] },
        { key: 'slack', name: 'Slack', connected: [] },
      ]),
    );
    expect(sent).not.toMatch(/callbackUrl|clientId|clientSecret|secretId|oauthMeta|connectKey/);
  });

  it('finds any app by name, says where it is connected, and lists it with no address', async () => {
    await connect(t.owner(), 'trello');

    model.script(callThen('listConnectable', { app: 'trello' }));
    await ask('Can you use Trello?');

    const sent = model.lastToolResult() ?? '';
    const listed = Connectable.parse(JSON.parse(sent));

    expect(listed.apps).toEqual([{ key: 'trello', name: 'Trello', connected: ['personal'] }]);
    expect(listed.mcpServers.map(({ name }) => name)).not.toContain('Trello');
    expect(sent).not.toMatch(/withone|passthrough|live::/i);
  });

  it('tests an MCP server for the agent: the ways that work, and why sign-in was refused', async () => {
    const url = mcp.url('/oauth/mcp');

    mcp.approvedAppsOnly(true);

    try {
      model.script(callThen('checkMcpServer', { url }));
      await ask('Connect the notes server');

      expect(JSON.parse(model.lastToolResult() ?? '')).toEqual({
        name: null,
        ways: ['oauth', 'bearer'],
        recommended: 'bearer',
        signIn: { ready: false, refused: `${new URL(url).host} only lets approved apps sign in` },
        toolsCount: 0,
      });
    } finally {
      mcp.approvedAppsOnly(false);
    }

    model.script(callThen('checkMcpServer', { url }));
    await ask('Try it again');

    expect(JSON.parse(model.lastToolResult() ?? '')).toMatchObject({
      recommended: 'oauth',
      signIn: { ready: true, refused: null },
    });

    model.script(callThen('checkMcpServer', { url: mcp.url('/nothing/here') }));
    await ask('And this one');

    expect(model.lastToolResult()).toContain('No MCP server answers at this address');
  });

  it('hides sign-in parts of an MCP address and lists at most 50 servers', async () => {
    await adminDb()
      .insert(mcpServers)
      .values(
        Array.from({ length: 55 }, (_, index) => ({
          id: `leaky${String(index).padStart(12, '0')}`,
          orgId: t.ids.org,
          name: `Leaky ${String(index).padStart(2, '0')}`,
          slug: `leaky_${index}`,
          url: `https://bob:hunter2@mcp.example.com/v1/mcp?token=query-secret#frag-secret`,
          transport: 'streamable_http' as const,
          auth: 'none' as const,
          status: 'disabled' as const,
        })),
      );

    model.script(callThen('listConnectable', {}));
    await ask('What can I connect?');

    const sent = model.lastToolResult() ?? '';
    const listed = Connectable.parse(JSON.parse(sent));

    expect(listed.mcpServers).toHaveLength(50);
    expect(listed.mcpServers.find((server) => server.name === 'Leaky 00')?.url).toBe(
      'https://mcp.example.com/v1/mcp',
    );
    expect(sent).not.toMatch(/hunter2|bob:|query-secret|frag-secret/);
  });

  it.each([
    ['integrations.connect', { key: 'openai', name: 'OpenAI', keys: { apiKey: 'sk-canary' } }],
    ['integrations.authorize', { key: 'googlesheets' }],
    ['assistant.addMcpServer', { url: 'https://mcp.example.com/mcp', auth: 'bearer' }],
    ['assistant.authorizeMcpServer', { id: 'k2Xp9aQ0vB7LmN4rT' }],
    ['assistant.startAppConnect', { slug: 'gmail' }],
    ['assistant.completeAppConnect', { ticket: 'x' }],
  ])('keeps %s away from the assistant', async (procedure, input) => {
    model.script(callThen('callApi', { procedure, input }));
    await ask('Connect it for me');

    expect(model.lastToolResult()).toContain('"DENIED"');
  });
});
