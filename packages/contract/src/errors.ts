import { PERMISSION_LACKING } from '@erxes/core-db/enums';
import type { ErrorMap } from '@orpc/contract';
import { z } from 'zod';
import { InvalidInput } from './common';

const Permissions = z.object({ permissions: z.array(z.string()) });

/**
 * Every error the API answers with, by code: its status and the shape of its
 * `data`. A procedure declares the codes it can answer with (`COMMON_ERRORS`
 * plus its module's), so clients get them typed: `isDefinedError(error) &&
 * error.code === 'TAKEN'` narrows `error.data`. The API throws them with
 * `fail()` (apps/api/src/http/errors.ts).
 */
export const ERRORS = {
  // Who may call (http/access.ts) and the organisation's standing.
  UNAUTHORIZED: { status: 401 },
  NOT_ALLOWED: {
    status: 403,
    data: z
      .object({ permission: z.string(), lacking: z.enum(PERMISSION_LACKING).optional() })
      .optional(),
  },
  // An API key's rules refuse the call; `rule` names the one that decided.
  KEY_NOT_ALLOWED: { status: 403, data: z.object({ rule: z.string() }) },
  PLUGIN_ONLY: { status: 403 },
  MEMBERS_ONLY: { status: 403 },
  ORG_REQUIRED: { status: 403 },
  SCOPE_REQUIRED: { status: 403 },
  SERVICE_TOKEN_REQUIRED: { status: 403 },
  CROSS_SITE: { status: 403 },
  // Signed in with an API key where only a signed-in session will do (managing API keys).
  SESSION_REQUIRED: { status: 403 },
  // A signed address (file links, payment callbacks) that is forged or expired.
  INVALID_SIGNATURE: { status: 403 },
  OWNER_ONLY: { status: 403 },
  OWN_ROLE: { status: 403 },
  OWN_ACCOUNT: { status: 403 },
  ORGANIZATION_DISABLED: { status: 403, data: z.object({ manageUrl: z.string().nullable() }) },
  NOT_IN_PLAN: { status: 402, data: z.object({ manageUrl: z.string().nullable() }).optional() },
  READ_ONLY: { status: 402 },
  TOO_MANY_REQUESTS: { status: 429 },
  // Open `/core/v1/stream` connections past the member's limit.
  TOO_MANY_STREAMS: { status: 429 },

  // Any procedure: input the contract refuses (or a body that isn't JSON), a missing record, a value
  // another record holds (a unique index, `field` names the input field;
  // `id` is that record when known), a stale list cursor.
  INVALID_INPUT: { status: 400, data: InvalidInput },
  INVALID_JSON: { status: 400 },
  REQUEST_TOO_LARGE: { status: 413, data: z.object({ maxSizeMb: z.number() }) },
  NOT_FOUND: { status: 404 },
  TAKEN: {
    status: 409,
    data: z.object({
      field: z.string(),
      id: z.string().optional(),
      values: z.array(z.string()).optional(),
    }),
  },
  INVALID_CURSOR: { status: 400 },
  INVALID_REFERENCE: { status: 400, data: z.object({ field: z.string() }) },

  // Shared checks (lib/).
  INVALID_TYPE: { status: 400 },
  INVALID_ACTOR: { status: 400 },
  INVALID_OWNER: { status: 400 },
  INVALID_FILTER: { status: 400 },
  FILTER_TOO_SLOW: { status: 400 },
  LIMIT_EXCEEDED: { status: 400 },
  MASS_DELETE_STOPPED: { status: 429 },
  INVALID_URL: { status: 400 },
  INVALID_FILE: { status: 400 },

  // Sign-in, passwords, two-factor, invitations, setup.
  INVALID_CREDENTIALS: { status: 401 },
  CHALLENGE_EXPIRED: { status: 401 },
  WRONG_CODE: { status: 400 },
  WRONG_PASSWORD: { status: 400 },
  SAME_PASSWORD: { status: 400 },
  TOO_MANY_ATTEMPTS: { status: 429 },
  ORGANIZATION_REQUIRED: { status: 400 },
  ALREADY_ENABLED: { status: 409 },
  NOT_ENABLED: { status: 409 },
  NOT_SET_UP: { status: 409 },
  INVALID_LINK: { status: 400 },
  NOT_INVITED: { status: 409 },
  SETUP_DISABLED: { status: 403 },
  SETUP_DONE: { status: 409 },
  LAST_OWNER: { status: 409 },
  /** Owners always sign in. */
  OWNER_SIGNS_IN: { status: 409 },
  /** Signing in needs an email to invite them at. */
  EMAIL_REQUIRED: { status: 400 },

  // Customer sign-in.
  INVALID_CODE: { status: 400 },
  INVALID_TOKEN: { status: 401 },
  TOO_MANY_CODES: { status: 429 },
  ORIGIN_NOT_ALLOWED: { status: 403 },
  UNKNOWN_PORTAL: { status: 400 },
  /**
   * The portal doesn't sign in this way, or codes can't reach this kind of address here; for
   * members, the plugin named isn't a sign-in provider of the organisation.
   */
  SIGN_IN_UNAVAILABLE: { status: 400 },
  LAST_LOGIN: { status: 409 },
  /** The customer hasn't texted the code yet (verify.mn): ask again in a moment. */
  CODE_PENDING: { status: 409 },
  /** A phone proven by texting a code has no account on the portal: sign up. */
  NO_ACCOUNT: { status: 404 },
  /** Google, Apple or Facebook didn't vouch for the token, or it is for another app. */
  INVALID_SOCIAL_TOKEN: { status: 401 },
  /** A portal's connection that isn't one of the organisation's for that integration. */
  UNKNOWN_CONNECTION: { status: 400 },
  /** A visitor's message can't reach the organisation: email isn't set up, or no address takes it. */
  CONTACT_UNAVAILABLE: { status: 503 },

  // Timeline, notifications, events.
  NOT_AUTHOR: { status: 403 },
  NO_TIMELINE: { status: 404 },
  TOO_MANY_REACTIONS: { status: 400 },
  INVALID_RECIPIENT: { status: 400 },
  ALWAYS_ON: { status: 400 },
  SUBJECT_REQUIRED: { status: 400 },
  NOTHING_TO_RETRY: { status: 400 },

  // Automations.
  INVALID_AUTOMATION: { status: 400, data: z.object({ problems: z.array(z.string()) }) },
  INVALID_STEP_INPUT: { status: 400 },
  NO_SUBJECT: { status: 400 },
  NO_MEMBERS: { status: 400 },
  NOT_ACTIVE: { status: 409 },
  NOT_FAILED: { status: 409 },
  NOT_RUNNING: { status: 409 },
  // An integration's step with no active connection of that integration to run on.
  NOT_CONNECTED: { status: 409 },
  SUBJECT_NOT_FOUND: { status: 422 },

  // Contacts, leads, tags, custom fields.
  NOT_A_LEAD: { status: 400 },
  INVALID_LEAD_STAGE: { status: 400, data: z.object({ stageId: z.string() }).optional() },
  LAST_OPEN_STAGE: { status: 409 },
  LEAD_STAGE_IN_USE: { status: 409, data: z.object({ count: z.int() }) },
  INVALID_TAG: { status: 400 },
  TAG_LIMIT: { status: 409 },
  /** A member keeps at most FAVORITES_MAX favorites. */
  FAVORITE_LIMIT: { status: 409 },
  /** An app's request on the consent page: expired, altered, or another member's. */
  APP_REQUEST_INVALID: { status: 400 }, // Branches and departments: at most LIST_MAX per organisation, read whole.
  UNIT_LIMIT: { status: 409 },
  /** Units still have the type: move them to another first. */
  UNIT_TYPE_IN_USE: { status: 409, data: z.object({ count: z.int() }) },
  /** Each kind keeps at least one active type. */
  LAST_UNIT_TYPE: { status: 409 },
  INVALID_FIELD: { status: 400, data: z.object({ fieldId: z.string() }) },
  INVALID_FIELD_VALUE: { status: 400, data: z.object({ fieldId: z.string() }) },
  INVALID_FIELD_GROUP: { status: 400, data: z.object({ groupId: z.string() }).optional() },
  FIELD_IN_USE: { status: 409, data: z.object({ fieldId: z.string() }).optional() },
  /** Converting a field would clear this many values that don't fit its new type. */
  UNCONVERTIBLE: { status: 409, data: z.object({ count: z.int() }) },
  // Data Extensions (the `dataextension` plugin): another change to the organisation's data
  // model held its tables past the lock timeout; the same change can be sent again.
  SCHEMA_BUSY: { status: 409 },
  // Only an archived object or field is deleted, which drops its data.
  ARCHIVE_FIRST: { status: 409 },
  // A Data Extensions field group still has fields: move or delete them first.
  GROUP_IN_USE: { status: 409, data: z.object({ count: z.int() }) },
  // A field a plugin declared: only that plugin changes it or writes its values.
  PLUGIN_FIELD: { status: 403, data: z.object({ fieldId: z.string(), plugin: z.string() }) },
  // `views.matches` on a member's own view: only views shared with the team decide for plugins.
  VIEW_NOT_SHARED: { status: 403 },
  /** Draft or scheduled broadcasts send to the view: change their audience first. */
  VIEW_IN_USE: { status: 409, data: z.object({ count: z.int() }) },

  // Products.
  INVALID_CATEGORY: { status: 400 },
  CATEGORY_HAS_CHILDREN: { status: 409 },
  INVALID_PRODUCT: { status: 400 },
  // A document would take a place's stock below 0 (`stockMoves.replace` with `requireStock`).
  INSUFFICIENT_STOCK: {
    status: 409,
    data: z.object({
      productId: z.string(),
      branchId: z.string().nullable(),
      departmentId: z.string().nullable(),
      /** The shelf and lot that ran short, when one did; null for the place as a whole. */
      locationId: z.string().nullable().optional(),
      lotId: z.string().nullable().optional(),
      /** What there was to take: on hand less what others reserved. */
      remainder: z.number(),
    }),
  },
  // A shelf still holds stock: move it out before archiving the shelf.
  LOCATION_IN_USE: { status: 409, data: z.object({ count: z.number() }) },
  // A serial number in stock already came in again (`stockMoves.replace`).
  SERIAL_IN_STOCK: {
    status: 409,
    data: z.object({ productId: z.string(), number: z.string() }),
  },
  // A serial-tracked product came in without its serial number, or in part of a unit
  // (`stockMoves.replace`): each unit comes in whole, under its own number.
  SERIAL_NUMBER_REQUIRED: { status: 400, data: z.object({ productId: z.string() }) },
  // A stock place names a unit that is not a branch (`branchId`) or a department
  // (`departmentId`) of the organisation; `id` is the unit asked for.
  INVALID_STOCK_PLACE: {
    status: 400,
    data: z.object({ field: z.string(), id: z.string() }),
  },
  // Goods coming in with no branch and no department, while the organisation keeps stock at
  // branches or departments: the empty place is the single warehouse of an organisation with one.
  EMPTY_STOCK_PLACE: { status: 409 },
  // A branch or department that holds stock or shelves: move the stock out first.
  UNIT_HOLDS_STOCK: { status: 409 },
  // With the accounting plugin installed, stock is adjusted by hand there, not with
  // `productInventories.set` or `increase`.
  STOCK_KEPT_BY_ACCOUNTING: { status: 403 },
  PLUGIN_NOT_INSTALLED: { status: 400 },

  // Files.
  FILE_TOO_LARGE: { status: 400, data: z.object({ maxSizeMb: z.number() }) },
  FILE_TYPE_NOT_ALLOWED: { status: 400, data: z.object({ allowedTypes: z.array(z.string()) }) },
  FILE_NOT_TEXT: { status: 400 },
  FILE_UNREADABLE: { status: 400 },
  FILE_BUSY: { status: 429 },
  UPLOAD_INCOMPLETE: { status: 409 },
  UPLOAD_CHANGED: { status: 409 },
  // The organisation's own bucket: not offered here (erxes.io, or the server's configuration sets
  // the storage), the bucket refused core's test file, or files are still stored in it.
  BUCKET_NOT_ALLOWED: { status: 403 },
  BUCKET_REFUSED: { status: 400 },
  BUCKET_IN_USE: { status: 409, data: z.object({ count: z.int() }) },
  // Signed upload links of the local driver (files.http.ts).
  CONTENT_TYPE_MISMATCH: { status: 400 },
  SIZE_MISMATCH: { status: 400 },
  ALREADY_UPLOADED: { status: 409 },

  // Payments.
  CURRENCY_NOT_SUPPORTED: { status: 400, data: z.object({ currency: z.string() }) },
  GATEWAY_REFUSED: { status: 400 },
  GATEWAY_IN_USE: { status: 409 },
  CONNECTION_IN_USE: { status: 409, data: z.object({ automations: z.array(z.string()) }) },
  APP_IN_USE: { status: 409 },
  KIND_CHANGED: { status: 400 },
  NO_GATEWAY: { status: 400 },
  NOT_PENDING: { status: 409 },
  NOT_TEST: { status: 400 },
  LINES_MISMATCH: { status: 400 },
  SPLIT_MISMATCH: { status: 400 },
  NOT_REFUNDABLE: { status: 409 },
  PARTIAL_NOT_SUPPORTED: { status: 409 },

  // Loyalty: a spend or a negative adjustment above what the owner may spend (`available`), a
  // reversal above what is left of its entry (`left`), a dedupe key sent again with another
  // request, a plugin the programme doesn't name, an archived programme, and setTier where the
  // tiers follow thresholds.
  INSUFFICIENT_POINTS: { status: 409, data: z.object({ available: z.int() }) },
  REVERSE_EXCEEDS: { status: 409, data: z.object({ left: z.int() }) },
  DEDUPE_MISMATCH: { status: 409 },
  SOURCE_NOT_ALLOWED: { status: 403 },
  PROGRAM_ARCHIVED: { status: 409 },
  TIER_BY_THRESHOLD: { status: 409 },

  // Broadcasts: the action doesn't fit where the broadcast stands (`status`), it lacks what
  // sending needs (`missing`), it names a placeholder that doesn't exist, or nobody can get it.
  BROADCAST_STATUS: { status: 409, data: z.object({ status: z.string() }) },
  BROADCAST_INCOMPLETE: { status: 400, data: z.object({ missing: z.array(z.string()) }) },
  UNKNOWN_PLACEHOLDER: { status: 400, data: z.object({ placeholders: z.array(z.string()) }) },
  NO_RECIPIENTS: { status: 409 },
  // An attachment that isn't a ready file of the organisation, or files too large together.
  BROADCAST_ATTACHMENT_UNAVAILABLE: { status: 400, data: z.object({ id: z.string() }) },
  BROADCAST_ATTACHMENTS_TOO_LARGE: { status: 400, data: z.object({ maxSizeMb: z.number() }) },
  // A recurring broadcast's schedule can't move from where it stands (`state`): pause what runs.
  REPEAT_STATE: { status: 409, data: z.object({ state: z.string() }) },
  // Production with no way to send email: it would only be written to the server's log.
  EMAIL_NOT_CONFIGURED: { status: 409 },
  // Production with no SMS connection (CallPro, Twilio in Settings › Integrations).
  SMS_NOT_CONFIGURED: { status: 409 },

  // eBarimt: not set up (Settings › Integrations), an unknown company number, the tax office down,
  // a receipt that can't print (not issued, or a return).
  EBARIMT_NOT_SET_UP: { status: 409 },
  // An eBarimt config that sent receipts: turn it off instead, so they can still be returned.
  EBARIMT_CONFIG_IN_USE: { status: 409 },
  // An invoice names an eBarimt config that is turned off, so its receipt could not be sent.
  EBARIMT_CONFIG_OFF: { status: 400 },
  RECEIPT_NOT_PRINTABLE: { status: 409 },
  // A plugin records only the receipts it sends itself (manifest `taxReceipts: 'own'`).
  TAX_RECEIPTS_NOT_OWN: { status: 403 },
  // A recorded return or replacement names a receipt that isn't an issued one still in force.
  RECEIPT_NOT_IN_FORCE: { status: 409 },
  // Only an unconfirmed receipt still in force is sent again by hand.
  RECEIPT_NOT_UNCONFIRMED: { status: 409 },
  COMPANY_NOT_FOUND: { status: 404 },
  TAX_OFFICE_UNAVAILABLE: { status: 503 },

  // erxes.io: workspaces and sign-in links (saas.http.ts).
  OWNER_REQUIRED: { status: 400 },
  /** The workspace was deleted: restore it before changing it. */
  WORKSPACE_DELETED: { status: 409 },
  /** Its purge has started (or is due): it can no longer be restored. */
  RESTORE_TOO_LATE: { status: 409 },
  TOKEN_USED: { status: 400 },
  NOT_A_MEMBER: { status: 403 },

  // Plugins, organisations, roles.
  INVALID_CLIENT: { status: 401 },
  NOT_INSTALLED: { status: 403 },
  NAMESPACE_REQUIRED: { status: 400 },
  INVALID_SCHEDULE: { status: 400 },
  PLUGIN_NOT_FOUND: { status: 404 },
  // A public route's plugin didn't answer in time, or couldn't be reached.
  PLUGIN_UNREACHABLE: { status: 502 },
  // A plugin asked to read another plugin's API that its manifest's `pluginReads` doesn't name,
  // or that the organisation's owner hasn't approved.
  READ_NOT_APPROVED: { status: 403 },
  INVALID_SUBDOMAIN: { status: 400 },
  UNKNOWN_PERMISSION: { status: 400, data: Permissions },
  // A manifest's action names an integration the manifest's `integrations` don't declare.
  UNKNOWN_INTEGRATION: { status: 400 },
  DUPLICATE_PERMISSION_SET: { status: 400 },
  OWNER_ONLY_PERMISSION: { status: 400, data: Permissions },
  BEYOND_OWN_PERMISSIONS: { status: 403, data: Permissions.optional() },
  ROLE_NOT_FOUND: { status: 404 },
  FIXED_ROLE: { status: 403 },
  BUILTIN_ROLE: { status: 403 },
  ROLE_IN_USE: { status: 409 },

  ASSISTANT_INVALID_MESSAGE: { status: 400, data: InvalidInput.optional() },
  ASSISTANT_MENTION_UNAVAILABLE: {
    status: 400,
    data: z.object({ type: z.string(), id: z.string() }),
  },
  ASSISTANT_FILE_UNAVAILABLE: { status: 400, data: z.object({ id: z.string() }) },
  ASSISTANT_FILE_UNREADABLE: {
    status: 400,
    data: z.object({ id: z.string(), reason: z.string() }),
  },
  ASSISTANT_FILE_TYPE_NOT_SUPPORTED: {
    status: 400,
    data: z.object({ id: z.string(), contentType: z.string() }),
  },
  ASSISTANT_FILE_TOO_LARGE: {
    status: 400,
    data: z.object({ id: z.string(), maxSizeMb: z.number() }),
  },
  ASSISTANT_FILE_BUSY: { status: 429, data: z.object({ id: z.string() }) },
  ASSISTANT_NO_CONNECTION: { status: 400 },
  ASSISTANT_KEY_UNREADABLE: { status: 400 },
  ASSISTANT_BUSY: { status: 409 },
  // An agent's run ended without an answer: the AI provider refused it, or it ran out of turns.
  AGENT_RUN_FAILED: { status: 502 },
  // A plugin's agent setup refused this conversation (its member may not use it here).
  AGENT_REFUSED: { status: 403, data: z.object({ plugin: z.string() }) },

  // Import and export.
  UNSUPPORTED_FILE: { status: 400 },
  INVALID_COLUMNS: { status: 400 },
  INVALID_MAPPING: { status: 400 },
  INVALID_OPTIONS: { status: 400 },
  IMPORT_LOCKED: { status: 409 },
  NOT_UNDOABLE: { status: 409 },
  NOT_SUPPORTED: { status: 400 },
  BANK_REFUSED: { status: 502 },
  MCP_UNREACHABLE: { status: 502 },
  MCP_REFUSED: { status: 400 },
  BANK_IN_USE: { status: 409 },
  TRANSFER_REPEATED: { status: 409 },
} satisfies ErrorMap;

export type ErrorCode = keyof typeof ERRORS;

const {
  UNAUTHORIZED,
  NOT_ALLOWED,
  KEY_NOT_ALLOWED,
  PLUGIN_ONLY,
  MEMBERS_ONLY,
  ORG_REQUIRED,
  SCOPE_REQUIRED,
  SERVICE_TOKEN_REQUIRED,
  ORGANIZATION_DISABLED,
  NOT_IN_PLAN,
  READ_ONLY,
  TOO_MANY_REQUESTS,
  INVALID_INPUT,
  NOT_FOUND,
  TAKEN,
  INVALID_CURSOR,
  INVALID_REFERENCE,
  INVALID_FILTER,
  FILTER_TOO_SLOW,
} = ERRORS;

/** What any procedure can answer with: access, standing, input, a missing record, a unique or reference conflict, a list filter. */
export const COMMON_ERRORS = {
  UNAUTHORIZED,
  NOT_ALLOWED,
  KEY_NOT_ALLOWED,
  PLUGIN_ONLY,
  MEMBERS_ONLY,
  ORG_REQUIRED,
  SCOPE_REQUIRED,
  SERVICE_TOKEN_REQUIRED,
  ORGANIZATION_DISABLED,
  NOT_IN_PLAN,
  READ_ONLY,
  TOO_MANY_REQUESTS,
  INVALID_INPUT,
  NOT_FOUND,
  TAKEN,
  INVALID_CURSOR,
  INVALID_REFERENCE,
  INVALID_FILTER,
  FILTER_TOO_SLOW,
};
