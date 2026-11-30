import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { items } from '#/db/schema.ts';
import { helperSetup } from '#/modules/helper/helper.ts';

const itemOf = async (orgId: string, name: string, description: string) => {
  const [item] = await withOrg(orgId, (tx) =>
    tx.insert(items).values({ orgId, name, description, createdBy: 'user-1' }).returning(),
  );

  if (!item) throw new Error('no item');

  return item;
};

const request = (orgId: string, instance: string) => ({
  orgId,
  key: 'helper',
  instance,
  conversation: 'user-1',
});

describe('helper', () => {
  it("answers core's setup with what the organisation's item says", async () => {
    const item = await itemOf('org-a', 'Blue chair', 'Oak legs, ships in 3 days');
    const setup = await helperSetup(request('org-a', item.id));

    expect(setup?.instructions).toContain('"Blue chair"');
    expect(setup?.instructions).toContain('Oak legs, ships in 3 days');
    expect(setup).not.toHaveProperty('keyId');
  });

  it("has no setup for another organisation's item or a missing one", async () => {
    const item = await itemOf('org-b', 'Red lamp', '');

    expect(await helperSetup(request('org-a', item.id))).toBeNull();
    expect(await helperSetup(request('org-b', 'no-such-item'))).toBeNull();
  });
});
