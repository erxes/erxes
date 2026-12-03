import type { PluginManifest } from '@erxes/core-contract';
import { config } from '#/config.ts';
import { AGENTS, PERMISSIONS } from '#/core.ts';
import { manifestJobs } from '#/jobs.ts';

/**
 * What the plugin adds to core, sent on every start. Every permission,
 * event and kind it names starts with `__id__.`; job names are its own.
 * A new scope waits for the owner's approval.
 */
export const manifest = {
  title: '__title__',
  description: '__description__',
  version: config.version,
  ui: { remote: '__id___ui', entry: config.uiEntryUrl },
  // `server.ts` serves the REST routes at /api/v1 and their document here.
  api: {
    url: `${config.publicUrl}/api`,
    docs: [{ audience: 'member', path: '/openapi/member.json' }],
  },
  // Running the helper spends the organisation's AI provider, so the owner approves it.
  scopes: ['agents:run'],
  agents: [
    {
      key: AGENTS.helper,
      name: '__title__ helper',
      summary: 'Answers questions about an item',
    },
    {
      key: AGENTS.teammate,
      name: '__title__ teammate',
      summary: "Runs the organisation's In Team agents when they are assigned or mentioned",
    },
  ],
  runsTeamAgents: true,
  // Runs started with `agents.pluginSubmit` end at `/api/events` (`onAgentEvent`).
  subscriptions: ['core.plugin_agent.*', 'core.notification.created'],
  permissions: [
    { action: PERMISSIONS.view, label: 'View items', group: '__title__' },
    { action: PERMISSIONS.manage, label: 'Create and change items', group: '__title__' },
  ],
  // Ready-made sets owners add to roles; core gives Members this one when the plugin is installed.
  permissionSets: [
    {
      key: 'member',
      label: '__title__ member',
      description: 'Views, creates and changes items',
      permissions: [PERMISSIONS.view, PERMISSIONS.manage],
      defaultRoles: ['member'],
    },
  ],
  jobs: manifestJobs,
} satisfies PluginManifest;
