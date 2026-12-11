import {
  CoreEvent,
  PluginAccess,
  type PluginAgentSetup,
  PluginAgentSetupRequest,
  PluginJobDelivery,
  PluginTier,
  PluginTransferRequest,
  PORTAL_TOKEN_KINDS,
  RecordAccessCheck,
} from '@erxes/core-contract';
import { z } from 'zod';
import { bodyDigest, verifyCoreToken, type VerifyOptions } from './coreToken';

/** The signed-in member a plugin UI calls the plugin's API for. */
export interface PluginMember {
  /** Who the call is for: the member, also when an agent acting for them calls (`agentKeyId`). */
  userId: string;
  /**
   * Set when an agent made the call for `userId`: the API key it acts by. Its `permissions` are
   * what both the key and the member allow.
   */
  agentKeyId?: string;
  orgId: string;
  /** `owner`, `admin`, `member` or a custom role key. */
  role: string;
  /** The member's actions in this plugin (from its manifest's `permissions`). */
  permissions: string[];
  /** `member.can('hr.leave.approve')` */
  can(action: string): boolean;
  /**
   * The plugin's tier in this organisation: `free` (erxes.io only), `starter`
   * (new.erxes.io only), `plus` or `pro`. Gate paid features with it.
   * Self-hosted: `pro`.
   */
  tier: PluginTier | null;
  /**
   * `full`, `warning` (payment retrying / ending at period end: still
   * works), `read_only` (left the plan: let them read and export, refuse
   * changes). Self-hosted: `full`.
   */
  access: PluginAccess;
  /** `member.canChange()`: false while read-only. */
  canChange(): boolean;
  /** As `saas.pluginPlan`'s `saas`: false on self-hosted installations. */
  saas: boolean;
  /**
   * As `saas.pluginPlan`'s `bundles`: the bundle codes the organisation has
   * live on Stripe, one per bundle bought. Empty on self-hosted.
   */
  bundles: string[];
  /**
   * erxes support on a visit (SaaS): an owner for a few hours. Refuse what would
   * outlast the visit (credentials, webhooks, forwarding to an address) when it
   * is `true`. Verified tokens always set it; members made by hand (tests) may not.
   */
  support?: boolean;
}

/**
 * A member signed into a plugin's own app with "Sign in with erxes". Access
 * tokens carry no plan, so `tier` is null, `access` is `off`, `saas` is false
 * and `bundles` is empty: ask core (`saas.pluginPlan`) before gating on them.
 */
export interface ErxesSignIn extends PluginMember {
  scope: string[];
}

/** Who is calling a plugin's automation action: core, for an automation's run. */
export interface CoreCall {
  orgId: string;
  /** The member the automation acts as. */
  userId: string;
  automationId: string;
  runId: string;
  stepId: string;
}

/** An event core delivered to the plugin's `<api.url>/events` (from its manifest's `subscriptions`). */
export const DeliveredEvent = z.object({
  id: z.string(),
  type: z.string(),
  organizationId: z.string(),
  createdAt: z.string(),
  // The JSON body carries ISO strings, where `CoreEvent` reads the row's dates.
  data: CoreEvent.extend({ occurredAt: z.iso.datetime(), createdAt: z.iso.datetime() }),
});

export type DeliveredEvent = z.infer<typeof DeliveredEvent>;

const member = (claims: {
  sub: string;
  org: string;
  role: string;
  permissions: string[];
  tier: PluginMember['tier'];
  starter?: boolean;
  access: PluginMember['access'];
  saas: boolean;
  bundles: string[];
  support?: boolean;
  agentKey?: string;
}): PluginMember => ({
  userId: claims.sub,
  ...(claims.agentKey ? { agentKeyId: claims.agentKey } : {}),
  orgId: claims.org,
  role: claims.role,
  permissions: claims.permissions,
  can: (action) => claims.role === 'owner' || claims.permissions.includes(action),
  tier: claims.starter ? 'starter' : claims.tier,
  access: claims.access,
  canChange: () => claims.access === 'full' || claims.access === 'warning',
  saas: claims.saas,
  bundles: claims.bundles,
  support: claims.support ?? false,
});

/**
 * The plan core signs into session and plugin-call tokens (self-hosted: `pro`, `full`, no bundles).
 * A claim of the wrong type or an unknown value fails verification: it never grants access.
 */
const PlanClaims = {
  // Null means no plan.
  tier: PluginTier.nullable(),
  // Core signs Starter as `free` and this: an SDK from before Starter refuses a tier it doesn't know.
  starter: z.boolean().default(false),
  access: PluginAccess,
  saas: z.boolean(),
  bundles: z.array(z.string()),
};

// Tokens from before core signed it are a team member's.
const SupportClaim = z.boolean().default(false);

const SessionClaims = z.object({
  sub: z.string().min(1),
  org: z.string(),
  role: z.string(),
  permissions: z.array(z.string()),
  support: SupportClaim,
  agentKey: z.string().min(1).optional(),
  ...PlanClaims,
});

/**
 * Verifies a member's plugin session token (`Authorization: Bearer …` from
 * erxes-ui's `pluginFetch`) with core's public keys: issued by core, for this
 * plugin, unexpired. Throws if not.
 */
export const verifyPluginSession = async (token: string, options: VerifyOptions) =>
  member(await verifyCoreToken(token, options, 'erxes-plugin-session+jwt', SessionClaims));

/**
 * Another plugin reading this plugin's API for an organisation (its manifest's `pluginReads`,
 * approved by the owner). It passes for a member: `userId` is `plugin:<name>`, `role` `plugin`,
 * and `can()` holds only for the approved permissions, so `reads(...)` procedures serve it as they
 * are.
 */
export interface PluginCall extends PluginMember {
  /** The calling plugin (`accounting`). */
  plugin: string;
}

const PluginCallClaims = z.object({
  sub: z.string().startsWith('plugin:'),
  org: z.string().min(1),
  plugin: z.string().min(1),
  permissions: z.array(z.string()),
  ...PlanClaims,
});

/**
 * Verifies a token core issued for another plugin to call this plugin's API (`Authorization:
 * Bearer …` from `core.fetchPlugin`): issued by core, for this plugin, unexpired (5 minutes).
 * Throws if not.
 */
export const verifyPluginCall = async (
  token: string,
  options: VerifyOptions,
): Promise<PluginCall> => {
  const claims = await verifyCoreToken(token, options, 'erxes-plugin-call+jwt', PluginCallClaims);

  if (claims.sub !== `plugin:${claims.plugin}`) throw new Error('not an erxes plugin call token');

  return { ...member({ ...claims, role: 'plugin' }), plugin: claims.plugin };
};

/** The bearer token of a request's `Authorization` header, if any. */
export const bearerOf = (authorization: string | undefined | null) =>
  authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() || null : null;

const CallClaims = z
  .object({
    org: z.string(),
    user: z.string(),
    automation: z.string(),
    run: z.string(),
    step: z.string(),
  })
  .transform((claims): CoreCall => ({
    orgId: claims.org,
    userId: claims.user,
    automationId: claims.automation,
    runId: claims.run,
    stepId: claims.step,
  }));

/**
 * Verifies the token core sends with an automation action
 * (`POST <api.url>/automations/actions/<type>`): issued by core, for this
 * plugin, unexpired. A retried call carries the same `Idempotency-Key` header
 * (`<run>:<step>`): record it with the action's effect so a retry does nothing twice.
 */
export const verifyCoreCall = (token: string, options: VerifyOptions): Promise<CoreCall> =>
  verifyCoreToken(token, options, 'erxes-core-call+jwt', CallClaims);

const AccessTokenClaims = z.object({
  sub: z.string().min(1),
  org: z.string(),
  role: z.string(),
  permissions: z.array(z.string()),
  // Core doesn't sign these into access tokens, so they read as no plan and
  // no access: ask core (`saas.pluginPlan`) when the plan matters.
  tier: PluginTier.nullable().default(null),
  access: PluginAccess.default('off'),
  saas: z.boolean().default(false),
  bundles: z.array(z.string()).default([]),
  support: SupportClaim,
  scope: z.string().transform((scope) => scope.split(' ')),
});

/**
 * Verifies an access token from "Sign in with erxes" (OAuth 2.1, PKCE) for the
 * plugin's own app: issued by core, for this client (the plugin), unexpired.
 * Discovery: `<coreUrl>/core/v1/.well-known/openid-configuration`.
 */
export const verifyErxesAccessToken = async (
  token: string,
  options: VerifyOptions,
): Promise<ErxesSignIn> => {
  const claims = await verifyCoreToken(token, options, 'at+jwt', AccessTokenClaims);

  return { ...member(claims), scope: claims.scope };
};

/** A customer signed in through core (`/portal/auth`), calling a plugin's `/portal/v1/me` routes. */
export interface CustomerSignIn {
  orgId: string;
  customerId: string;
  /**
   * The portal the customer signed in to. Serve your record on it (the one you attached with
   * `portals.attach` or `portals.save`), and refuse a portal you're not on.
   */
  portalId: string;
  /**
   * The core agent talking to the customer for that portal, when core minted the token for
   * one; null for the customer's own sign-in.
   */
  agentId: string | null;
}

/** The `sid` prefix of a token core mints for its agent talking to a customer. */
const AGENT_SESSION = 'agent:';

const CustomerClaims = z
  .object({
    sub: z.string().min(1),
    org: z.string().min(1),
    pid: z.string().min(1),
    sid: z.string().optional(),
  })
  .transform((claims): CustomerSignIn => ({
    orgId: claims.org,
    customerId: claims.sub,
    portalId: claims.pid,
    agentId: claims.sid?.startsWith(AGENT_SESSION) ? claims.sid.slice(AGENT_SESSION.length) : null,
  }));

/**
 * Verifies a customer's access token from the `Authorization` header with
 * core's public keys: issued by core for customers, unexpired. Key the
 * customer's data by `orgId` and `customerId`. Signing out reaches plugins
 * when the token expires (15 minutes); ask core (`GET /portal/me` with this
 * token and the portal's) where that matters. Throws if not valid.
 */
export const verifyCustomerToken = async (
  authorization: string | undefined | null,
  options: { coreUrl: string },
): Promise<CustomerSignIn> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no customer token');

  return verifyCoreToken(token, options, 'customer+jwt', CustomerClaims, 'erxes-customer');
};

/**
 * Who traded the portal token: the portal's server with a `secret` portal key, its web or
 * mobile app with a `publishable` one, or core's `agent` talking to the portal's customers.
 */
export type PortalKeyKind = (typeof PORTAL_TOKEN_KINDS)[number];

/** A portal's server or app calling a plugin, with a token core gave it for a portal key. */
export interface PortalCall {
  orgId: string;
  /** Serve your record on this portal; refuse a portal you're not on. */
  portalId: string;
  /** The portal key it traded (`agent:<id>` for core's agent). */
  keyId: string;
  kind: PortalKeyKind;
  /** The web address a browser traded a publishable key from; null from apps and servers. */
  origin: string | null;
}

const PortalClaims = z
  .object({
    org: z.string().min(1),
    sub: z.string().min(1),
    kid: z.string().min(1),
    knd: z.enum(PORTAL_TOKEN_KINDS).optional(),
    ori: z.string().optional(),
  })
  .transform((claims): PortalCall => ({
    orgId: claims.org,
    portalId: claims.sub,
    keyId: claims.kid,
    // Tokens from before keys had kinds: a secret key's, or core's agent's.
    kind: claims.knd ?? (claims.kid.startsWith(AGENT_SESSION) ? 'agent' : 'secret'),
    origin: claims.ori ?? null,
  }));

/**
 * Verifies a portal token from the `X-Portal-Token` header with core's public keys: core
 * issued it for one of the portal's keys (`POST /core/v1/portal-auth/token`), and it
 * is unexpired. A revoked key's tokens stop within 15 minutes. Throws if not valid. For a
 * plugin's `/portal/v1` routes use `verifyPortalRequest`, which also checks the browser's
 * address and the customer.
 */
export const verifyPortalToken = async (
  token: string | undefined | null,
  options: { coreUrl: string },
): Promise<PortalCall> => {
  if (!token) throw new Error('no portal token');

  return verifyCoreToken(token, options, 'portal+jwt', PortalClaims, 'erxes-portal');
};

const EventClaims = z.object({ sha: z.string(), event: z.string(), org: z.string() });

/**
 * Verifies an event delivery and returns the event: the `Authorization`
 * token is core's, for this plugin, unexpired, and signs this exact body
 * (pass the raw body text, not parsed JSON). Throws if anything is off.
 * Deliveries can repeat and arrive out of order: handle each `event.id`
 * once, and act on the totals in the payload, not on arrival order.
 */
export const verifyCoreEvent = async (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<DeliveredEvent> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-event+jwt', EventClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  const event = DeliveredEvent.parse(JSON.parse(rawBody));

  if (event.id !== claims.event || event.organizationId !== claims.org)
    throw new Error('the event does not match the token');

  return event;
};

/** A call from outside erxes that core forwarded to the plugin's `/public` route. */
export interface PublicCall {
  /** The organisation the caller's address named, which has the plugin installed. */
  orgId: string;
  /** Core's id for this call. */
  callId: string;
}

const PublicClaims = z.object({ sha: z.string(), public: z.string(), org: z.string() });

/**
 * Verifies a call core forwarded to `<api.url>/public/<path>` (one of the manifest's
 * `publicPaths`) and returns its organisation: the token is core's, for this plugin, at most a
 * minute old, and signs this exact body (its raw text, or its bytes from `express.raw` for one
 * that isn't text; '' without one). Throws if not. The caller is anyone on the internet: check
 * what they send (a webhook's signature).
 */
export const verifyPublicCall = async (
  authorization: string | undefined | null,
  rawBody: string | Uint8Array<ArrayBuffer>,
  options: VerifyOptions,
): Promise<PublicCall> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-public+jwt', PublicClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  return { orgId: claims.org, callId: claims.public };
};

const JobClaims = z.object({ sha: z.string(), job: z.string(), org: z.string() });

/**
 * Verifies one attempt of a job core POSTed to `<api.url>/jobs/<name>` and
 * returns it: the token is core's, for this plugin, unexpired, and signs this
 * exact body (pass the raw body text). Throws if anything is off. Answer 2xx
 * when done; anything else retries. A job can run more than once: the
 * `Idempotency-Key` header is its `jobId`.
 */
export const verifyCoreJob = async (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<PluginJobDelivery> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-job+jwt', JobClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  const job = PluginJobDelivery.parse(JSON.parse(rawBody));

  if (job.jobId !== claims.job || job.orgId !== claims.org)
    throw new Error('the job does not match the token');

  return job;
};

const AgentClaims = z.object({ sha: z.string(), agent: z.string(), org: z.string() });

/** What a plugin answers core's agent setup request with (`PluginAgentSetup`, defaults left out). */
export type PluginAgentSetupAnswer = z.input<typeof PluginAgentSetup>;

/**
 * Verifies core's request for one conversation's setup of an agent the manifest's `agents`
 * declares (`POST <api.url>/agents/<key>/setup`) and returns it: the token is core's, for this
 * plugin, unexpired, and signs this exact body (pass the raw body text). Throws if anything is off.
 * Answer 200 with a `PluginAgentSetupAnswer` for `orgId`, `instance` and `conversation` within
 * 10 seconds, or 403 to refuse the conversation (a member who may not use `instance`: they get
 * `AGENT_REFUSED`); anything else fails the run. Core asks again whenever a server opens the
 * conversation.
 */
export const verifyCoreAgentSetup = async (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<PluginAgentSetupRequest> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-agent+jwt', AgentClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  const request = PluginAgentSetupRequest.parse(JSON.parse(rawBody));

  if (request.orgId !== claims.org) throw new Error('the request does not match the token');

  return request;
};

const AccessClaims = z.object({ sha: z.string(), access: z.string(), org: z.string() });

/**
 * Verifies core's question for a timeline with `recordAccess` (`POST <api.url>/timelines/access`)
 * and returns it: may `userId` read record `id` of timeline `type`? The token is core's, for this
 * plugin, unexpired, and signs this exact body (pass the raw body text). Answer
 * `{ "allowed": true }` or `{ "allowed": false }` within 5 seconds; anything else is no.
 */
export const verifyCoreAccessCheck = async (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<RecordAccessCheck> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-access+jwt', AccessClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  const check = RecordAccessCheck.parse(JSON.parse(rawBody));

  if (check.orgId !== claims.org) throw new Error('the check does not match the token');

  return check;
};

const TransferClaims = z.object({ sha: z.string(), transfer: z.string(), org: z.string() });

/**
 * Verifies a request core POSTed to `<api.url>/transfer/export` or `/transfer/import` for a
 * record type the manifest's `transfer` declares, and returns it: the token is core's, for this
 * plugin, unexpired, and signs this exact body (pass the raw body text). Throws if anything is off.
 * `kind: 'export'` asks for up to `limit` rows after `cursor`: answer `{ rows, cursor }`, rows
 * keyed by column, cursor null on the last page. `kind: 'import'` sends a batch of `rows`:
 * answer `{ rows: [{ rowNumber, action, recordId?, error? }] }`, and with `dryRun` change
 * nothing. Answer as `userId` may see and change. A retried batch carries the same
 * `requestId` (the `Idempotency-Key` header): write it once.
 */
export const verifyCoreTransfer = async (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<PluginTransferRequest> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-transfer+jwt', TransferClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  const request = PluginTransferRequest.parse(JSON.parse(rawBody));

  if (request.requestId !== claims.transfer || request.orgId !== claims.org)
    throw new Error('the request does not match the token');

  return request;
};
