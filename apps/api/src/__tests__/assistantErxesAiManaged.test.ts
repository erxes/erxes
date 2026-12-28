import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { useErxesGateway } from './erxesGateway';
import { connectProvider, lastToolResult, type Script } from './fakeModel';
import { useTwoOrgs } from './support';

const SOME_ID = 'k2Xp9aQ0vB7LmN4rT';

const Connectable = z.object({
  integrations: z.array(
    z.object({ key: z.string(), connectable: z.boolean(), connected: z.boolean() }),
  ),
});

const callThen =
  (tool: string): Script =>
  (request) =>
    lastToolResult(request) === null ? { tool, input: {} } : { text: 'Done.' };

describe('Erxes AI in Settings › Integrations on SaaS, where the platform holds its key', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const gateway = useErxesGateway(t, ['anthropic/claude-sonnet-5.5']);

  const aiTiles = async () =>
    (await t.owner().integrations.list()).data.filter((tile) => tile.category === 'ai');

  it('lists Erxes AI alone under AI Provider, connected and with no key to fill in', async () => {
    expect(await aiTiles()).toEqual([
      expect.objectContaining({
        key: 'erxes',
        name: 'Erxes AI',
        keyed: false,
        fields: [],
        status: { state: 'connected', count: null },
      }),
    ]);
  });

  it('needs attention while the platform token is missing', async () => {
    const token = config.saas.platformToken;

    Object.assign(config.saas, { platformToken: undefined });

    try {
      expect(await aiTiles()).toEqual([
        expect.objectContaining({ key: 'erxes', status: { state: 'attention', count: null } }),
      ]);
    } finally {
      Object.assign(config.saas, { platformToken: token });
    }
  });

  it('refuses to connect, change, list or remove an Erxes AI key', async () => {
    const owner = t.owner();
    const managed = { status: 404, code: 'NOT_FOUND' };

    await expect(connectProvider(owner, 'sk-erxes-own-key-0001', 'erxes')).rejects.toMatchObject(
      managed,
    );
    await expect(
      owner.integrations.update({ key: 'erxes', id: SOME_ID, keys: { apiKey: 'sk-other' } }),
    ).rejects.toMatchObject(managed);
    await expect(owner.integrations.remove({ key: 'erxes', id: SOME_ID })).rejects.toMatchObject(
      managed,
    );
    await expect(owner.integrations.connections({ key: 'erxes' })).rejects.toMatchObject(managed);
  });

  it('tells the assistant Erxes AI is connected, with no Connect card to offer', async () => {
    gateway().script(callThen('listConnectable'));
    await chat(t.owner(), { message: userMessage('What can I connect?') });

    const { integrations } = Connectable.parse(JSON.parse(gateway().lastToolResult()));

    const ai = integrations.filter(({ key }) =>
      [
        'erxes',
        'openai',
        'anthropic',
        'openrouter',
        'trustedrouter',
        'kimi',
        'kimi-code',
        'grok',
      ].includes(key),
    );

    expect(ai).toEqual([{ key: 'erxes', connectable: false, connected: true }]);
  });
});
