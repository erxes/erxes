import { MEMORY_MAX } from '@erxes/core-contract/agentMemory';
import { agentMemories, type Db } from '@erxes/core-db';
import { eq, inArray } from 'drizzle-orm';

interface Fact {
  id: string;
  ownerKind: string;
  ownerId: string;
  key: string;
  customerId: string | null;
  updatedAt: Date;
}

const ownerOf = (fact: Pick<Fact, 'ownerKind' | 'ownerId'>) =>
  JSON.stringify([fact.ownerKind, fact.ownerId]);

const slotOf = (fact: Pick<Fact, 'ownerKind' | 'ownerId' | 'key'>) =>
  JSON.stringify([fact.ownerKind, fact.ownerId, fact.key]);

const newestFirst = (a: Fact, b: Fact) => b.updatedAt.getTime() - a.updatedAt.getTime();

const winners = (facts: Fact[], otherIds: string[], taken: Set<string>) => {
  const rank = (fact: Fact) => otherIds.indexOf(fact.customerId ?? '');
  const ordered = facts.toSorted((a, b) => rank(a) - rank(b) || newestFirst(a, b));

  return ordered.filter((fact) => {
    const slot = slotOf(fact);

    if (taken.has(slot)) return false;

    taken.add(slot);

    return true;
  });
};

const withinCap = (facts: Fact[], counts: Map<string, number>) =>
  facts.toSorted(newestFirst).filter((fact) => {
    const owner = ownerOf(fact);
    const used = counts.get(owner) ?? 0;

    if (used >= MEMORY_MAX) return false;

    counts.set(owner, used + 1);

    return true;
  });

export const moveMemories = async (tx: Db, keepId: string, otherIds: string[]) => {
  const facts = await tx
    .select({
      id: agentMemories.id,
      ownerKind: agentMemories.ownerKind,
      ownerId: agentMemories.ownerId,
      key: agentMemories.key,
      customerId: agentMemories.customerId,
      updatedAt: agentMemories.updatedAt,
    })
    .from(agentMemories)
    .where(inArray(agentMemories.customerId, otherIds))
    .for('update');

  if (!facts.length) return;

  const kept = await tx
    .select({
      ownerKind: agentMemories.ownerKind,
      ownerId: agentMemories.ownerId,
      key: agentMemories.key,
    })
    .from(agentMemories)
    .where(eq(agentMemories.customerId, keepId));

  const counts = new Map<string, number>();

  for (const fact of kept) counts.set(ownerOf(fact), (counts.get(ownerOf(fact)) ?? 0) + 1);

  const moving = withinCap(winners(facts, otherIds, new Set(kept.map(slotOf))), counts);
  const movingIds = new Set(moving.map((fact) => fact.id));
  const dropped = facts.filter((fact) => !movingIds.has(fact.id)).map((fact) => fact.id);

  if (dropped.length) await tx.delete(agentMemories).where(inArray(agentMemories.id, dropped));

  if (movingIds.size) {
    await tx
      .update(agentMemories)
      .set({ customerId: keepId })
      .where(inArray(agentMemories.id, [...movingIds]));
  }
};
