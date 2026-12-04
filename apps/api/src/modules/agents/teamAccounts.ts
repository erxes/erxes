import {
  agents,
  type Db,
  newId,
  pluginInstallations,
  plugins,
  users,
  withOrg,
} from '@erxes/core-db';
import { and, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { inOrder } from '~/lib/sequence';
import { installedWhere } from '~/modules/plugins/pluginDelivery';
import { splitFullName } from '~/modules/users/userProfile';

export const nameOf = (name: string) => ({ ...splitFullName(name), fullName: name });

export const teamRunners = async (client: Db) => {
  const rows = await client
    .select({
      plugin: plugins.name,
      manifest: plugins.manifest,
      scopes: pluginInstallations.grantedScopes,
    })
    .from(pluginInstallations)
    .innerJoin(plugins, eq(plugins.name, pluginInstallations.plugin))
    .where(installedWhere())
    .orderBy(plugins.name);

  return rows.flatMap(({ plugin, manifest, scopes }) =>
    manifest?.runsTeamAgents && scopes.includes('agents:run')
      ? [{ plugin, title: manifest.title }]
      : [],
  );
};

const runnerFor = async (client: Db, userId: string | null, chosen: string | null) => {
  const runners = (await teamRunners(client)).map((runner) => runner.plugin);

  if (chosen) {
    if (runners.includes(chosen)) return chosen;

    const message = `${chosen} is not an installed plugin that runs team agents`;

    throw fail('INVALID_INPUT', message, { issues: [{ path: ['runner'], message }] });
  }

  const [account] = userId
    ? await client.select({ plugin: users.plugin }).from(users).where(eq(users.id, userId))
    : [];

  return runners.find((runner) => runner === account?.plugin) ?? runners[0] ?? null;
};

const accountRunBy = (plugin: string | null) => ({
  kind: plugin ? ('bot' as const) : ('agent' as const),
  plugin,
  offWithPlugin: false,
});

export const placeInTeam = async (
  client: Db,
  agent: { id: string; name: string; userId: string | null },
  team: { inTeam: boolean; runner: string | null },
) => {
  if (!team.inTeam) {
    if (agent.userId)
      await client
        .update(users)
        .set({ status: 'disabled', updatedAt: sql`now()` })
        .where(eq(users.id, agent.userId));

    return;
  }

  const account = {
    ...accountRunBy(await runnerFor(client, agent.userId, team.runner)),
    status: 'active' as const,
  };

  if (agent.userId) {
    await client
      .update(users)
      .set({ ...account, updatedAt: sql`now()` })
      .where(eq(users.id, agent.userId));

    return;
  }

  const userId = newId();

  await client.insert(users).values({
    id: userId,
    ...nameOf(agent.name),
    canSignIn: false,
    role: 'member',
    ...account,
  });
  await client.update(agents).set({ userId }).where(eq(agents.id, agent.id));
};

export const placeTeamAgents = async (client: Db) => {
  const runners = (await teamRunners(client)).map((runner) => runner.plugin);
  const [first = null] = runners;
  const accounts = inArray(users.id, client.select({ id: agents.userId }).from(agents));

  const elsewhere = runners.length
    ? or(isNull(users.plugin), notInArray(users.plugin, runners))
    : isNotNull(users.plugin);

  await client
    .update(users)
    .set({ ...accountRunBy(first), updatedAt: sql`now()` })
    .where(and(accounts, eq(users.status, 'active'), elsewhere));

  await client
    .update(users)
    .set({ ...accountRunBy(null), updatedAt: sql`now()` })
    .where(and(accounts, ne(users.status, 'active'), isNotNull(users.plugin), elsewhere));
};

export const syncTeamAgents = async (client: Db, plugin: string) => {
  const installed = await client
    .select({ orgId: pluginInstallations.orgId })
    .from(pluginInstallations)
    .where(eq(pluginInstallations.plugin, plugin));

  await inOrder(installed, ({ orgId }) => withOrg(orgId, placeTeamAgents));
};
