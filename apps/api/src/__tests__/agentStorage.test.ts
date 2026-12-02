import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { registerStorageConformance } from '@earendil-works/pi-durable/testing';
import { ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable';
import { newId, schema, withSystem } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { openAgentStorage, StorageBusy } from '~/modules/agents/storage';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('agent storage', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  // pi-durable's own suite: commits, ids, documents, tasks and reads behave as pi expects.
  registerStorageConformance({ describe, expect, it }, 'core_agent_*', async (use) => {
    const storage = await openAgentStorage(t.ids.org, `conformance:${newId()}`);

    try {
      await use(storage);
    } finally {
      await storage.close(BACKGROUND_CONTEXT);
    }
  });

  it('lets one server at a time run a storage, and no other organisation', async () => {
    const key = `lease:${newId()}`;
    const first = await openAgentStorage(t.ids.org, key);

    await expect(openAgentStorage(t.ids.org, key)).rejects.toBeInstanceOf(StorageBusy);
    await first.close(BACKGROUND_CONTEXT);

    const again = await openAgentStorage(t.ids.org, key);

    await again.close(BACKGROUND_CONTEXT);
    await expect(openAgentStorage(t.ids.otherOrg, key)).rejects.toBeInstanceOf(StorageBusy);
  });

  it('lets only the server that took a run-out lease write the storage', async () => {
    const key = `taken:${newId()}`;
    const root = [[{ type: 'conversation' as const, value: { id: ROOT_CONVERSATION_ID } }]];
    const first = await openAgentStorage(t.ids.org, key);

    await withSystem('test: run a lease out', (tx) =>
      tx
        .update(schema.agentDurableMetadata)
        .set({ leaseUntil: new Date(Date.now() - 1000) })
        .where(eq(schema.agentDurableMetadata.storageKey, key)),
    );

    const second = await openAgentStorage(t.ids.org, key);

    await expect(first.commit(root, () => undefined, BACKGROUND_CONTEXT)).rejects.toBeInstanceOf(
      StorageBusy,
    );
    await expect(second.commit(root, () => undefined, BACKGROUND_CONTEXT)).resolves.toEqual({
      stored: 1,
    });

    await first.close(BACKGROUND_CONTEXT);
    await second.close(BACKGROUND_CONTEXT);
  });
});
