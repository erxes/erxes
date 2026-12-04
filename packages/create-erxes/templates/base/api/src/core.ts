import { createCoreClient } from '@erxes/plugin-sdk';
import { config, PLUGIN } from '#/config.ts';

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
export const AGENTS = { helper: 'helper', teammate: 'teammate' } as const;
