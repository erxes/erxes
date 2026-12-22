import {
  ENTITLEMENT_STATUSES,
  ORGANIZATION_STATUSES,
  PLUGIN_ACCESS,
  PLUGIN_TIERS,
} from '@erxes/core-db/enums';
import { oc } from '@orpc/contract';
import { COMMON_ERRORS, ERRORS } from './errors';
import { z } from 'zod';
import { OrganizationRegion } from './organizations';

/**
 * The plugin tiers, lowest first. erxes.io's lowest is Free, never billed; new.erxes.io has no Free
 * and bills Starter instead. Both sell Plus and Pro.
 */
export const PluginTier = z.enum(PLUGIN_TIERS);

export type PluginTier = z.infer<typeof PluginTier>;

export const EntitlementStatus = z.enum(ENTITLEMENT_STATUSES);

export const PluginAccess = z.enum(PLUGIN_ACCESS);

export type PluginAccess = z.infer<typeof PluginAccess>;

export const OrganizationStatus = z.enum(ORGANIZATION_STATUSES);

const SaasOwner = z.object({
  email: z.string().trim().check(z.email()).max(254),
  fullName: z.string().trim().max(200).optional(),
});

/**
 * erxes.io → core: create (or rename, or enable/disable) an organisation's
 * workspace. `PUT /core/v1/saas/organizations/{id}` with
 * `Authorization: Bearer <SAAS_PLATFORM_TOKEN>`. Plugins and tiers are not
 * sent: core reads them from the organisation's Stripe customer.
 */
export const SaasWorkspace = z.object({
  organization: OrganizationRegion.extend({
    subdomain: z.string().trim().toLowerCase().max(63),
    name: z.string().trim().min(1).max(100),
  }),
  /** The owner, when the workspace is new here (signs in through erxes.io's hand-off). */
  owner: SaasOwner.optional(),
  status: OrganizationStatus.optional(),
  /** The organisation's Stripe customer, where core reads its plugins and bundles. */
  stripeCustomerId: z
    .string()
    .trim()
    .regex(/^cus_[A-Za-z0-9]+$/)
    .max(255)
    .optional(),
});

export type SaasWorkspace = z.infer<typeof SaasWorkspace>;

export const SaasOwnerChange = SaasOwner.extend({
  previousEmail: SaasOwner.shape.email.optional(),
});

export type SaasOwnerChange = z.infer<typeof SaasOwnerChange>;

export const SubscriptionInfo = z.object({
  /** False on self-hosted installations: every plugin, no tiers. */
  saas: z.boolean(),
  /**
   * The deployment (`PLUGINS_AUTO_INSTALL`, self-hosted) or the SaaS plan installs the plugins
   * and grants what they ask for: there is nothing to install or approve, so Settings › Plugins
   * is hidden.
   */
  pluginsManaged: z.boolean(),
  aiLocked: z.boolean(),
  organizationStatus: OrganizationStatus,
  plugins: z.array(
    z.object({
      code: z.string(),
      title: z.string(),
      tier: PluginTier.nullable(),
      status: EntitlementStatus.nullable(),
      access: PluginAccess,
      /** Read-only until then, then off (if it isn't bought again). */
      readOnlyUntil: z.iso.datetime().nullable(),
      installed: z.boolean(),
    }),
  ),
  /** Where the owner manages the subscription (erxes.io). */
  manageUrl: z.string().nullable(),
  bugReportUrl: z.string().nullable(),
  /** When erxes.io was last asked. */
  checkedAt: z.iso.datetime().nullable(),
});

export type SubscriptionInfo = z.infer<typeof SubscriptionInfo>;

/** For a plugin: its tier here (gate Plus/Pro features with it) and what it may do. Self-hosted: `pro`, `full`. */
export const PluginPlan = z.object({
  saas: z.boolean(),
  tier: PluginTier.nullable(),
  status: EntitlementStatus.nullable(),
  access: PluginAccess,
  readOnlyUntil: z.iso.datetime().nullable(),
  /**
   * The bundle codes the organisation has live on Stripe, one per bundle bought
   * (`business-school-10-people` twice when bought twice). Gifted bundles are not on
   * Stripe, so they are not here. Empty on self-hosted.
   */
  bundles: z.array(z.string()),
});

export type PluginPlan = z.infer<typeof PluginPlan>;

const { LIMIT_EXCEEDED } = ERRORS;

/** What these procedures answer with besides the common errors. */
const base = oc.errors({ ...COMMON_ERRORS, LIMIT_EXCEEDED });

export const saasContract = {
  plan: base
    .route({
      method: 'GET',
      path: '/plan',
      summary: 'Get the subscription plan',
      description: "The organisation's subscription: each plugin's tier, status and access",
    })
    .output(SubscriptionInfo),
  pluginPlan: base
    .route({
      method: 'GET',
      path: '/plan/plugin',
      summary: 'Get a plugin’s plan',
      description: 'For the calling plugin: its tier and what it may do (read-only, off)',
    })
    .output(PluginPlan),
};
