import { agentMemories, newId } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const factsOf = async (ownerId: string) =>
  (
    await adminDb()
      .select({
        customerId: agentMemories.customerId,
        key: agentMemories.key,
        content: agentMemories.content,
      })
      .from(agentMemories)
      .where(eq(agentMemories.ownerId, ownerId))
  ).toSorted((a, b) => a.key.localeCompare(b.key));

describe('customer merge keeps agent memories', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const remember = (
    ownerId: string,
    customerId: string,
    facts: { key: string; content: string; at?: string }[],
  ) =>
    adminDb()
      .insert(agentMemories)
      .values(
        facts.map(({ key, content, at }) => ({
          id: newId(),
          orgId: t.ids.org,
          ownerKind: 'agent' as const,
          ownerId,
          customerId,
          key,
          content,
          source: 'member' as const,
          ...(at ? { updatedAt: new Date(at) } : {}),
        })),
      );

  const newCustomer = async (firstName: string) =>
    (await t.owner().customers.create({ firstName })).id;

  const threeCustomers = async () => ({
    keep: await newCustomer('Keep'),
    first: await newCustomer('First'),
    second: await newCustomer('Second'),
  });

  it('moves facts to the kept customer, the kept and the first duplicate winning a clash', async () => {
    const { keep, first, second } = await threeCustomers();
    const owner = newId();

    await remember(owner, keep, [{ key: 'size', content: 'Kept size' }]);
    await remember(owner, first, [
      { key: 'size', content: 'First size' },
      { key: 'color', content: 'First color' },
      { key: 'only-first', content: 'Only first' },
    ]);
    await remember(owner, second, [
      { key: 'color', content: 'Second color', at: '2030-01-01T00:00:00Z' },
      { key: 'only-second', content: 'Only second' },
    ]);

    await t.owner().customers.merge({ ids: [keep, first, second], keepId: keep });

    expect(await factsOf(owner)).toEqual([
      { customerId: keep, key: 'color', content: 'First color' },
      { customerId: keep, key: 'only-first', content: 'Only first' },
      { customerId: keep, key: 'only-second', content: 'Only second' },
      { customerId: keep, key: 'size', content: 'Kept size' },
    ]);
  });

  it('moves no more than the memory cap, the newest first', async () => {
    const { keep, first } = await threeCustomers();
    const owner = newId();

    await remember(
      owner,
      keep,
      Array.from({ length: 98 }, (_, index) => ({ key: `kept-${index}`, content: 'Kept' })),
    );
    await remember(owner, first, [
      { key: 'old', content: 'Old', at: '2020-01-01T00:00:00Z' },
      { key: 'newer', content: 'Newer', at: '2021-01-01T00:00:00Z' },
      { key: 'newest', content: 'Newest', at: '2022-01-01T00:00:00Z' },
    ]);

    await t.owner().customers.merge({ ids: [keep, first], keepId: keep });

    const facts = await factsOf(owner);

    expect(facts).toHaveLength(100);
    expect(facts.every((fact) => fact.customerId === keep)).toBe(true);
    expect(facts.map((fact) => fact.key)).toEqual(expect.arrayContaining(['newest', 'newer']));
    expect(facts.map((fact) => fact.key)).not.toContain('old');
  });
});
