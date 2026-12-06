import { agentChats, agentMemories, customers, newId } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { type HrAssistant, hrAssistant } from './pluginRest';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0177';

describe('agent memory rules', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: HrAssistant['model'];
  let hr: HrAssistant['hr'];

  const newAgent = (name: string) =>
    t.owner().agents.create({ name, instructions: 'You help.', access: { areas: {} } });

  beforeAll(async () => {
    ({ model, hr } = await hrAssistant(t, KEY));
  });

  afterAll(() => Promise.all([model.close(), hr.close()]));

  it('refuses a secret in the key and keeps ordinary keys', async () => {
    const agent = await newAgent('Keys');

    const secretKeys = [
      'sk-abcdefghijklmnop1234',
      'ghp_abcdefghijklmnopqrstu1234',
      'xoxb-1234567890-abc',
    ];

    await Promise.all(
      secretKeys.map((key) =>
        expect(
          t.owner().agents.saveMemory({ id: agent.id, key, content: 'Reply in English' }),
        ).rejects.toMatchObject({
          code: 'INVALID_INPUT',
          data: { issues: [expect.objectContaining({ path: ['key'] })] },
        }),
      ),
    );

    await Promise.all(
      ['reply-language', 'price-currency', 'api-docs-url'].map((key) =>
        expect(
          t.owner().agents.saveMemory({ id: agent.id, key, content: 'Plain fact' }),
        ).resolves.toMatchObject({ key }),
      ),
    );

    expect((await t.owner().agents.memories({ id: agent.id })).data).toHaveLength(3);
  });

  it('keeps two keyless facts with the same opening words; an explicit key replaces', async () => {
    const agent = await newAgent('Delivery');

    const save = (input: { content: string; key?: string }) =>
      t.owner().agents.saveMemory({ id: agent.id, ...input });

    const monday = await save({ content: 'The customer prefers delivery on Mondays' });
    const friday = await save({ content: 'The customer prefers delivery on Fridays' });
    const again = await save({ content: 'The customer prefers delivery on Mondays' });

    expect(friday.id).not.toBe(monday.id);
    expect(again.id).toBe(monday.id);
    expect(
      (await t.owner().agents.memories({ id: agent.id })).data.map((row) => row.content).toSorted(),
    ).toEqual([
      'The customer prefers delivery on Fridays',
      'The customer prefers delivery on Mondays',
    ]);

    await save({ key: 'hours', content: 'Open 9 to 6' });
    const replaced = await save({ key: 'hours', content: 'Open 10 to 6' });

    const hours = (await t.owner().agents.memories({ id: agent.id })).data.filter(
      (row) => row.key === 'hours',
    );

    expect(hours).toEqual([expect.objectContaining({ id: replaced.id, content: 'Open 10 to 6' })]);
  });

  it('saves a repeated keyless fact once', async () => {
    const agent = await newAgent('Repeats');

    const save = (content: string) => t.owner().agents.saveMemory({ id: agent.id, content });

    await save('The customer prefers delivery on Mondays');
    const friday = await save('The customer prefers delivery on Fridays');
    const again = await save('The customer prefers delivery on Fridays');

    expect(again).toMatchObject({ id: friday.id, key: friday.key });
    expect((await t.owner().agents.memories({ id: agent.id })).data).toHaveLength(2);
  });

  it('an edit keeps its key and customer unless it names new ones', async () => {
    const agent = await newAgent('Scopes');
    const ann = await t.owner().customers.create({ firstName: 'Ann' });
    const bat = await t.owner().customers.create({ firstName: 'Bat' });

    const fact = await t
      .owner()
      .agents.saveMemory({ id: agent.id, key: 'size', content: 'Wears M', customerId: ann.id });

    const kept = await t
      .owner()
      .agents.saveMemory({ id: agent.id, memoryId: fact.id, content: 'Wears L' });

    expect(kept).toMatchObject({ key: 'size', customerId: ann.id, content: 'Wears L' });

    await t
      .owner()
      .agents.saveMemory({ id: agent.id, key: 'size', content: 'Wears S', customerId: bat.id });

    await expect(
      t.owner().agents.saveMemory({
        id: agent.id,
        memoryId: fact.id,
        content: 'Wears L',
        customerId: bat.id,
      }),
    ).rejects.toMatchObject({ code: 'TAKEN' });

    const moved = await t.owner().agents.saveMemory({
      id: agent.id,
      memoryId: fact.id,
      key: 'shoe-size',
      content: 'Shoe 42',
      customerId: bat.id,
    });

    expect(moved).toMatchObject({ key: 'shoe-size', customerId: bat.id, customerName: 'Bat' });

    const general = await t.owner().agents.saveMemory({
      id: agent.id,
      memoryId: fact.id,
      content: 'Shoe 42',
      customerId: null,
    });

    expect(general).toMatchObject({ key: 'shoe-size', customerId: null });
  });

  it('an edit into a full customer scope is refused', async () => {
    const agent = await newAgent('Full');
    const ann = await t.owner().customers.create({ firstName: 'Ann' });
    const fact = await t.owner().agents.saveMemory({ id: agent.id, content: 'General fact' });

    await adminDb()
      .insert(agentMemories)
      .values(
        Array.from({ length: 100 }, (_, index) => ({
          id: newId(),
          orgId: t.ids.org,
          ownerKind: 'agent' as const,
          ownerId: agent.id,
          customerId: ann.id,
          key: `fact-${index}`,
          content: `Fact ${index}`,
          source: 'member' as const,
        })),
      );

    await expect(
      t.owner().agents.saveMemory({
        id: agent.id,
        memoryId: fact.id,
        content: 'General fact',
        customerId: ann.id,
      }),
    ).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
  });

  it("refuses a customer the organisation doesn't have, in a chat and in memory", async () => {
    const agent = await newAgent('Strict');
    const theirs = await t.other().customers.create({ firstName: 'Zed' });
    const ours = await t.owner().customers.create({ firstName: 'Ann' });

    await Promise.all(
      ['no-such-customer1', theirs.id].map((customerId) =>
        expect(
          t.hr().agents.submit({ id: agent.id, key: `k-${customerId}`, customerId, text: 'Hi' }),
        ).rejects.toMatchObject({ status: 404 }),
      ),
    );

    expect(
      await adminDb().select().from(agentChats).where(eq(agentChats.agentId, agent.id)),
    ).toEqual([]);

    const memory = (customerId: string | null) => ({
      id: newId(),
      orgId: t.ids.org,
      ownerKind: 'agent' as const,
      ownerId: agent.id,
      customerId,
      key: newId(6).toLowerCase(),
      content: 'Fact',
      source: 'member' as const,
    });

    const refused = await adminDb()
      .insert(agentMemories)
      .values(memory(theirs.id))
      .then(
        () => null,
        (error: unknown) => error,
      );

    expect(refused).toHaveProperty('cause.constraint', 'core_agent_memories_customer_id_fkey');
    await adminDb()
      .insert(agentMemories)
      .values([memory(ours.id), memory(null)]);

    await adminDb().delete(customers).where(eq(customers.id, ours.id));

    const left = await adminDb()
      .select({ customerId: agentMemories.customerId })
      .from(agentMemories)
      .where(eq(agentMemories.ownerId, agent.id));

    expect(left).toEqual([{ customerId: null }]);
  });
});
