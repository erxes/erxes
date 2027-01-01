# api

Node 26 runs the TypeScript directly; imports carry `.ts` and `#/` is `src/`.

- `src/main.ts` starts in this order: migrations, `core.registerManifest(manifest)`,
  then the server. Core installs the plugin itself in development
  (`PLUGINS_AUTO_INSTALL`).
- `src/core.ts` holds the core client, `src/manifest.ts` the manifest. Every permission, event
  and kind in the manifest starts with `__id__.`. A new scope waits for the
  owner's approval, so ask for one only when a procedure needs it. Owners and
  admins hold every permission; a permission set with `defaultRoles: ['member']`
  is what members get on install, and owners change it from there.
- `src/server.ts` verifies the session token, or another plugin's call token
  (`verifyPluginCall`), on `/api/rpc/*` and `/api/v1/*` and hands procedures
  `context.member` (`PluginMember`: `orgId`, `userId`, `can()`, `canChange()`).
  A plugin call's `userId` is `plugin:<name>` and its permissions are the reads
  the owner approved, so `reads(...)` serves it unchanged.
- To read another plugin's API, name it in the manifest's `pluginReads`
  (`{ plugin, permissions, reason }`, the owner approves it) and call
  `core.fetchPlugin(orgId, plugin, '/v1/...')`, outside `context.tx`.
- `src/orpc.ts`: build every procedure on `reads(action)` or `writes(action)`.
  Both check the permission, name it in the API document (`checksPermission`, so
  the assistant offers a route only to who holds it), and run the handler in `withOrg(member.orgId)`, so
  row-level security shows `context.tx` one organisation's rows. Queries carry
  no org filter; only an insert sets `orgId`, from `context.member`.
- An agent's change gets Undo when the API can take it back: PATCH beside a GET, a POST that
  answers 201 beside a DELETE, a DELETE beside `/restore`. Mark a route that sends something out of
  erxes or removes for good `spec: asksFirst('outside')` or `asksFirst('permanent')`, from
  `@erxes/core-contract`, so an agent asks the member first. Any other DELETE asks by itself.
- Call core (`core.forOrg(orgId)...`) outside `context.tx`; a failed core call
  must not roll back the plugin's own change.
- What happens to a record is an event: publish it with core's core_publish_event SQL function
  in `context.tx`, so it commits with the change, with a `summary`,
  a flat payload, `entityType` (a type in the manifest's `timelines`) and
  `entityId`. It appears on the record's Activity tab, and on the customer's or
  company's too when it names `subjectType` and `subjectId`. A retried event
  adds nothing. A member's change names them as `p_actor_user_id` and
  `context.member.agentKeyId` as `p_agent_key_id`, so a change an agent made for
  them shows "Agent" and a notified bot can tell. `activities.create` is for entries that are not events. Tests
  run on core's own `core_publish_event` (`src/test/core-calls.sql`): assert an
  event by reading `core_events` in `withOrg`, and an audit entry in `core_audit_logs`.
- Background work is a job in `src/jobs.ts`, which the manifest declares
  (`jobs`, with an optional `cron` in UTC, `onInstall` and `retry`). Queue one inside the
  change that needs it, `enqueueJob(context.tx, { orgId, name, payload })` from
  `@erxes/plugin-sdk`, so it exists only if the change commits. Core POSTs it
  to `/api/jobs/<name>`, which `src/server.ts` checks with `verifyCoreJob`, and
  retries until it answers 2xx. A job may run twice: key its effect by `jobId`.
- An agent the plugin runs on core's engine, with the organisation's AI provider, is an entry
  in the manifest's `agents` (`{ key, name, summary }`, scope `agents:run`), as
  `src/modules/helper` does. Core POSTs `{ orgId, key, instance, conversation }` to
  `/api/agents/<key>/setup` whenever it opens a conversation; `src/coreCalls.ts` checks it with
  `verifyCoreAgentSetup` and answers `PluginAgentSetupAnswer` (instructions, and optionally
  provider, model, `keyId`, `web`, `audience`, `portalId`, `customerId`). `keyId` is a key a
  member made for the plugin (`apiKeys.create` with `plugin`); without one the agent answers from
  its instructions. `knowledge: true` lets it search the plugin's own articles: answer
  `/api/agents/<key>/knowledge`, checked with `verifyCoreAgentKnowledge`, with the passages that
  `instance` may tell. `audience: 'team'` is for an agent members talk with, like the helper.
  Run it with `core.forOrg(orgId).agents.pluginAsk(...)` (waits for the answer)
  or `pluginSubmit` (the answer comes to `/api/events` as `core.plugin_agent.finished`),
  outside `context.tx`: build that procedure on `callsCore(action)`. Pass the asking member as
  `forUserId`, so the run does only what both its key and that member may; leave it out only for
  the plugin's own background work, which then has the key's rights. When the agent calls this
  plugin's routes, `context.member.userId` is that member and `agentKeyId` names the key, so
  "my items" stays the member's. In a member's assistant chat the setup request names them
  (`userId`, with their `permissions` here) and they chose the `instance`: answer 403 for an
  instance they may not use, as `src/coreCalls.ts` does when `helperSetup` has none; the member
  then reads "not allowed", not an outage.__botDoc__
- An automation action is an entry in the manifest's `actions`; core POSTs
  each run to `/api/automations/actions/<type>`, checked with `verifyCoreCall`.
  An action that acts through one of the manifest's `integrations` names it
  (`integration: 'facebook'`): the builder lists it under that integration. A field that picks one of the plugin's records is
  `{ key: 'pipelineId', label: 'Pipeline', type: 'plugin_record', recordType: 'pipeline' }`,
  and `dependsOn: 'pipelineId'` on another narrows it to that pipeline's. Web
  fills the list from `GET /api/automations/records/<recordType>?parent=<value>`,
  sent with the member's session token like `/api/rpc/*`; answer
  `[{ value, label }]` with the records that member may see. Never ask a member
  to type an id; `multiple: true` takes a list. Name what the action answers in `outputs`
  (`[{ key: 'dealId', label: 'Deal', type: 'text', recordType: 'deal' }]`), and for each
  event the record it is about (`record: 'Order'`) and what its payload holds in `fields`:
  "Insert data" lists them as "The order", and a `recordType` puts the value in that
  type's pickers ("Order created: Order"). `core.registerManifest` answers `warnings`
  for what is missing; `src/main.ts` logs them.
- A number per team member other plugins use (what a seller sold, for payroll) is an entry in
  the manifest's `dataOutputs` (`key`, `label`, `unit`, `permission`, `fields`) and a member
  route `POST /api/dataOutputs/<key>` marked `spec: readsByPost`, with `DataOutputRequest` in
  and `DataOutputAnswer` out from `@erxes/core-contract`. Answer money in the smallest unit,
  what names no member in `unassigned`, and `limited: true` when the member may not see it all.
- A record the plugin keeps for team members (HR's people) is `memberRecords` in the manifest
  (`label`, `permission`) and a member route `POST /api/memberRecords`, with
  `MemberRecordsRequest` in and `MemberRecordsAnswer` out from `@erxes/core-contract`. Core's
  invite and add screens then offer "Also add to <label>". Adding someone twice must be safe.
- A fact the plugin computes about a customer or company (total spent, last
  order) is a field in the manifest's `fields` (`code`, `contentType`, `label`,
  `type`: number, date, text, select or multiselect). Core shows it read-only
  and members filter and save views by it; `filterable: false` keeps it a
  column and sort key only, when a relation filters by the same records. Write values with
  `core.forOrg(orgId).dataValues.setPluginValues({ contentType, values })` (scope
  `fields:write`, up to 500, `value: null` clears) after the change commits; it
  adds nothing to the timeline and sends no event. Members see the fields only
  while the plugin has `fields:write` there, so fill the values that existed
  before in a job with `onInstall: true`: core runs it once when an
  organisation installs the plugin or approves its new scopes.
- Records that belong to customers or companies (deals, orders, tickets) are a
  relation in the manifest's `relations` (`key`, `contentType`, `label`,
  `view`, `permission?`, `fields`: `key`, `label`, `type` text, number, date,
  boolean, select, member or product, `options`, `array`, `money`, and
  `measures`: which of `sum`, `avg`, `min`, `max` the filter lists for a
  number or date field, all when absent). Members then filter
  contacts by them, live, with no values to sync: "Deals: count ≥ 3 where
  Stage is Won", "Deals: Amount (total) > 1,000,000", "Deals: Closed (latest)
  more than 60 days ago". Keep a view `<plugin>_*` in a migration, owned by the
  plugin's role, with `record_id` (the customer's or company's id) and one
  column per field, and grant it:
  `GRANT SELECT ON sales_customer_deals TO erxes_core_reader;`. It reads the
  plugin's tables as their owner, so their row level security keeps it to the
  organisation. Index what it joins on (`org_id`, the customer id).
- Fields members add to the plugin's own records (Data Extensions) go on a record type in
  the manifest's `objects`, each naming a view `<plugin>_*` its role owns and grants to
  `erxes_core_reader`, with `id`, a column per own field and `custom_fields jsonb`.
  Keep the values in a `custom_fields` jsonb column by field id, and before saving check
  the patch with `core.forOrg(orgId).dataValues.check({ recordType, current, patch,
  create, userId, appliesTo })`: it answers the record's values to save, or 400
  INVALID_INPUT naming each value. Read the fields with `dataFields.list` and their
  groups with `dataFieldGroups.list`; filter and sort lists by `custom_fields`.
- A segment (a price list's audience, a campaign's) is a shared view members
  build in core. Store its id; `views.list({ recordType })` lists the shared
  ones and `views.matches({ viewId, recordIds })` says which records it
  matches now (scope `views:read`, up to 500 ids).
- Members import the plugin's records from CSV or Excel and export them through
  core's import and export, at Contacts › Settings › Import & export
  (`/contacts/settings/import-export`). Declare each record type in the
  manifest's `transfer` (`type: '__id__:<record>'`, `label`, `columns`, and
  `exportPermission` and `importPermission` from its `permissions`). Core keeps
  the file, the mapping, the check and the jobs, and asks the API: POST
  `/api/transfer/export` wants up to `limit` rows after `cursor`, answered
  `{ rows, cursor }` (rows keyed by column, cursor null on the last page);
  POST `/api/transfer/import` sends `rows` of `{ rowNumber, values }`, answered
  `{ rows: [{ rowNumber, action, recordId?, error? }] }`, changing nothing when
  `dryRun`; a type's `batchStart` column (a voucher's date) keeps the rows
  without it in the batch of the row above. Check each with `verifyCoreTransfer` and answer as its `userId` may
  see and change. A retried batch keeps its `requestId`: write it once.
- Tests: `vite-plus/test`, run with `call(procedure, input, { context: { member } })`.
  `src/test/setup.ts` gives each file its own database, owned by a role without
  BYPASSRLS, so row-level security is real in tests.
