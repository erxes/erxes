import type { PluginManifest } from '@erxes/core-contract';
import { createCoreClient } from '@erxes/plugin-sdk';
import { config, PLUGIN } from '#/config.ts';
import { manifestJobs } from '#/jobs.ts';

/**
 * Core, called as this plugin: `core.forOrg(orgId).customers.get({ id })`.
 * Tokens last 15 minutes and carry the scopes the organisation granted.
 * Call core from the API only, outside request transactions.
 */
export const core = createCoreClient({
  coreUrl: config.coreUrl,
  plugin: PLUGIN,
  clientSecret: config.pluginSecret,
});

/** The actions members can be granted in core's roles. */
export const PERMISSIONS = {
  view: '__id__.item.view',
  manage: '__id__.item.manage',
} as const;

/** The agents it runs on core's engine (`modules/helper`): core asks `/api/agents/<key>/setup`. */
export const AGENTS = { helper: 'helper' } as const;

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
  ],
  // Runs started with `agents.pluginSubmit` end at `/api/events` (`onAgentEvent`).
  subscriptions: ['core.plugin_agent.*'],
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
