import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { askThroughAutomation } from './automationAsk';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, lastToolResult, type Script } from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0041';

const callThen =
  (procedure: string): Script =>
  (request) =>
    lastToolResult(request) === null
      ? { tool: 'callApi', input: { procedure, input: {} } }
      : { text: 'Done.' };

const agentOf = async (api: CoreClient) => {
  const { data } = await api.users.list({ limit: 100 });

  return data.filter((user) => user.kind === 'agent');
};

describe('the org assistant', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('is one team member per organisation that never signs in or becomes an owner', async () => {
    const [agent, ...more] = await agentOf(t.owner());

    expect(more).toEqual([]);
    expect(agent).toMatchObject({
      fullName: 'Org assistant',
      canSignIn: false,
      role: 'member',
      status: 'active',
    });
    expect(await agentOf(t.other())).toHaveLength(1);

    const id = agent?.id ?? '';

    await expect(
      t.owner().users.allowSignIn({ id, email: 'assistant@acme.mn' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(t.owner().users.update({ id, role: 'owner' })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('runs an automation’s task in a chat of whoever turned it on, acting as itself', async () => {
    model.script(() => ({ text: 'Nothing new.' }));

    const { run, steps } = await askThroughAutomation(t.owner(), 'Daily check', 'Anything new?');

    const { threadId } = z
      .object({ threadId: z.string() })
      .parse(steps.find((step) => step.stepId === 'ask')?.output);

    const [agent] = await agentOf(t.owner());

    expect(run.status).toBe('succeeded');
    await expect(t.owner().assistant.thread({ id: threadId })).resolves.toMatchObject({
      actsAs: agent?.id,
    });
  });

  it('says its own role is missing a permission the member has', async () => {
    model.script(callThen('audit.list'));

    await askThroughAutomation(t.owner(), 'Audit check', 'List the audit log');

    expect(model.lastToolResult()).toContain("The org assistant's role doesn't allow audit.view");
  });

  it('says the member is missing a permission its role has', async () => {
    const [agent] = await agentOf(t.owner());

    const role = await t.owner().roles.create({
      name: 'Automations only',
      permissions: ['automations.view', 'automations.manage'],
    });

    await t.owner().users.update({ id: agent?.id ?? '', role: 'admin' });
    await t.owner().users.update({ id: t.ids.member, role: role.key });
    model.script(callThen('audit.list'));

    await askThroughAutomation(t.member(), 'Audit by member', 'List the audit log');

    expect(model.lastToolResult()).toContain(
      "You don't have audit.view, so the org assistant can't do it for you",
    );
  });
});
