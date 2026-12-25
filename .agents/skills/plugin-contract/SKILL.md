---
name: plugin-contract
description: Breaking change or not, for what plugins depend on. Use when changing or removing a procedure, field or error code in packages/contract, an event schema, the core_publish_event, core_record_audit, core_live_signal, core_enqueue_job or core_erase_record_history SQL functions, packages/plugin-sdk, the SHARED list in packages/ui/src/federation.ts, exports of packages/ui, or when releasing those packages.
---

Plugins live in their own repos and upgrade on their own schedule, so every change here is either
additive or a versioned breaking change. The HR plugin is the first consumer.

1. Say which surface changes:
   - the HTTP contract (`packages/contract/src/*.ts` and the OpenAPI document). Plugin UIs call it
     through `@erxes/core-contract/client`, which bundles `routes.json` into each plugin build, so
     a plugin built before a path moved keeps calling the old one;
   - event payloads (`src/events.ts`) and the SQL functions plugins call in their own transaction:
     `core_publish_event`, `core_record_audit`, `core_live_signal`, `core_enqueue_job`
     (`packages/db/drizzle/0060_plugin_jobs.sql`), which queues a job the manifest's `jobs` declares,
     and `core_erase_record_history` (`packages/db/drizzle/0196_erase_record_history_keeps_events.sql`),
     which erases a record the plugin deleted for good from core's timelines and notifications; its
     events stay for deliveries still due, without their timeline line, until retention.
     Core's own events name the record (`entityId`, `subjectId`) and what changed, never the row:
     a subscriber reads the record from core. A plugin event with a `summary` goes on the
     timeline of the record it names: `entityType` (a type the plugin's manifest declares in
     `timelines`) and `entityId`, and the customer or company in `subjectType` and `subjectId`;
     one event can reach both (`timelineConsumer` in
     `apps/api/src/modules/events/coreConsumers.ts`). Another plugin's or an undeclared type is
     ignored. `activities.create` is for entries that are not events, and `activities.importNote`
     brings an old note in with its author and date, once per `dedupeKey`. A timeline with
     `recordAccess: true` asks the plugin before a member reads or notes on a record: core POSTs
     `{ orgId, userId, type, id }` to `/timelines/access` (checked by `verifyCoreAccessCheck`),
     and anything but `{ "allowed": true }` within 5 s is a 403;
   - `@erxes/plugin-sdk` and the plugin manifest (`PluginManifest`), with what core POSTs to a
     plugin's API: events to `/events`, actions to `/automations/actions/<type>`, jobs to
     `/jobs/<name>` (`PluginJobDelivery` in `src/pluginJobs.ts`, checked by `verifyCoreJob`),
     transfer requests to `/transfer/export` and `/transfer/import` (below), and, for a plugin
     with `signIn` and the `users:sign_in` scope, a member's login and password to `/auth/sign-in`
     (`PluginSignInRequest` in `src/pluginSignIn.ts`, checked by `verifyCoreSignIn`), answered
     200 with a `PluginSignInIdentity` or 401. Core links the identity's `subject` to a member,
     so a `subject` that changes signs the same person in as someone new.
     The manifest's `agents` (`PluginAgent` in `src/pluginAgents.ts`: `key`, `name`, `summary`)
     are agents the plugin runs on core's engine with scope `agents:run`: `agents.pluginSubmit`,
     `pluginAsk`, `pluginRuns` and `pluginRestart` name the agent `key`, the plugin's `instance`
     and `conversation`. Core POSTs `PluginAgentSetupRequest` to `/agents/<key>/setup` (checked by
     `verifyCoreAgentSetup`) whenever a server opens a conversation and expects `PluginAgentSetup`
     within 10 s; its `keyId` must be a key made with `apiKeys.create`'s `plugin` for that plugin
     (403 `KEY_NOT_ALLOWED`). Its `knowledge` gives the agent `searchKnowledge`: core POSTs
     `PluginAgentKnowledgeRequest` to `/agents/<key>/knowledge` (`verifyCoreAgentKnowledge`) and
     expects `PluginAgentKnowledge` within 10 s; a failure only tells the agent it could not look.
     Its `audience` (`PluginAgentAudience`) is `customer` by default, or
     `team` for an agent members talk with, which names permissions and records and serves no
     portal. A message's `forUserId` names an active member the run acts for: each call does only
     what both the key and that member may, a refusal's `lacking` says which of them lacks it (also
     on the run's listed call, `AgentCall`'s `permission` and `lacking`), and
     anyone else (off, a bot, another organisation's) is 404. The plugin routes it calls see that
     member as the session's `sub` (`PluginMember.userId`), with the key in the `agentKey` claim
     (`agentKeyId`), which an event the plugin publishes for them names next to the actor
     (`core_publish_event`'s `p_agent_key_id`, `EventInput.agentKeyId`; another organisation's
     key is refused) so its timeline entry and a notified bot carry it. Every event core hands
     out (`CoreEvent`: a plugin's `/events`, a webhook, `events.list`, an automation's `event`)
     names it as `agentKeyId`, core's own changes too, and null for a person's own. Without `forUserId` the run has the key's own rights: that is for the plugin's
     own background work, and a run a person starts always names them. A key, an agent's too, uses only the
     organisation's connections it opens (`core_api_keys.integrations`) or manages, never its
     maker's personal ones. `agents.pluginThread` opens a conversation in the assistant chat of an
     active member who holds `assistant.chat` (`core_assistant_threads` with `plugin`, `agentKey`,
     `instance`; a member starts one with `assistant.send`'s same fields, typing any `instance`):
     its id is the `conversation`, the setup request names the member as `userId` with their
     actions in the plugin as `permissions`, and the setup must refuse an `instance` that member
     may not use by answering 403: the member gets 403 `AGENT_REFUSED` (`data.plugin`), while
     any other failure is 502 `AGENT_RUN_FAILED`, whose message says why only to a plugin calling.
     A first message that fails leaves no thread. Every run there acts for them, with or without `forUserId`, and a portal setup
     fails it. Every message the plugin sends there is an `assistant.plugin` entry,
     `{ postedBy: { plugin }, parts, sent }`: `parts` what the chat shows (`shown`, else the text),
     `sent` the text the agent got, so the chat shows it as the plugin's, never as the member's
     words. Runs end as `core.plugin_agent.finished`, `failed` and `handed_off`
     (`PluginAgentFinished`, `PluginAgentFailed`, `PluginAgentHandedOff`) to that plugin alone;
     `finished` and `failed` carry the run's `usage`. `pluginSubmit`'s `whenBusy: 'steer'` joins
     a working run, which answers once.
     The setup's `actions` (`PluginAgentActions` in `src/pluginAgentActions.ts`, customers' agents
     only) are the owner's rules for calls that change something: `allow`, `ask` or `never` per
     procedure, `otherwise` for the rest, and a limit per customer and 24 hours. Core asks setup
     again before each such call (`apps/api/src/modules/agents/actionGuard.ts`) and makes none
     without an answer. A call that must ask is stored and goes to that plugin alone as
     `core.plugin_agent.approval_requested` (`PluginAgentApprovalRequested`); `pluginApprovals`
     lists them and `pluginDecide` answers one for a member, never erxes support, making exactly
     the stored call at most once. An approval ends `done`, `failed`, `unknown`, `declined`,
     `expired` (24 hours) or `cancelled`. `test` calls and stores nothing. `pluginActions` lists
     what a portal's agent can change. An agent without a key reads its portal's routes, and
     changes something there only with `actions`.
     The path, the shapes, the typ `erxes-core-agent+jwt` and the event names are the contract.
     A bot is a team member a plugin owns: `users.add` with `bot: true` (scope `users:write`)
     gives `kind: 'bot'` and `plugin` its name. Only that plugin edits it or names it as an
     `actorUserId`; people who manage the team switch it off and on, and uninstalling the plugin
     switches it off until a reinstall. People mention it and assign it records, and what it is
     notified of reaches that plugin alone at `/events` as `core.notification.created`
     (`BotNotification` in `src/notifications.ts`: kind, title, record, actor, `agentKeyId` when an
     agent acting for the actor caused it, and a mention's `noteId` and `noteBody`) when the manifest subscribes, never an inbox, email or webhook. `users.list`
     gives a plugin bots only with `kind: 'bot'`. With `timelines:write` a plugin adds entries on
     other installed plugins' record types with `activities.create`, as itself or its own bot and
     without `occurredAt`, shown under that record's own permission and record access. The event
     name, its payload, the `kind` and `plugin` fields and the scope are the contract.
     A made agent In Team is an AI employee core runs itself: its team account stays
     `kind: 'agent'`, and no plugin runs it or hears what it is assigned or mentioned in.
     An action field `{ type: 'plugin_record', recordType, dependsOn?, multiple? }` (`ActionField` in
     `src/automationRuns.ts`) lets the member pick one of the plugin's records: web calls
     `GET <api.url>/automations/records/<recordType>?parent=<the dependsOn input's value>` with the
     member's session token and expects `[{ value, label }]`. Changing an input clears the inputs
     that depend on it. An action may name one of the manifest's `integrations` (`integration`,
     else 400 `UNKNOWN_INTEGRATION`): the catalog's `ActionInfo` carries it as
     `integration: '<plugin>.<key>'` with `integrationName`, and the builder groups it there and
     lists it on the integration's page. An action's `outputs` and an event's `fields` (`DataField`: `key`, `label`,
     `type`, `recordType?`) name what its answer or payload holds, under the event's `record`
     ("The order"); `registerManifest` answers `warnings` for what is missing. The builder offers
     them in "Insert data" as
     `{{steps.<step id>.output.<key>}}` and `{{event.payload.<key>}}`, so renaming a key breaks
     saved automations. A field with `recordType` holds one of the plugin's record ids: conditions
     pick it from `GET <api.url>/automations/records/<recordType>` without `parent`, so that
     route answers every record of the type then ("Pipeline · Stage"), and that type's record
     pickers offer it. The route, the query key `parent` and the answer's shape are the contract.
     The manifest's `pluginReads` (`PluginRead`: `plugin`, `permissions`, `reason`, in
     `packages/contract/src/pluginReads.ts`) lets a plugin read another plugin's API for an
     organisation: the owner approves it like a scope (stored in the installation's granted scopes
     as `reads:<permission>`), and `plugins.callToken` (`apps/api/src/modules/plugins/pluginCalls.ts`)
     issues a 5-minute token, typ `erxes-plugin-call+jwt`, `aud` the plugin read, `sub`
     `plugin:<caller>`, claims `org`, `plugin`, `permissions` (approved and declared by the plugin
     read), `tier`, `access`, `saas` and `bundles` (as `saas.pluginPlan` answers them, also in
     member session tokens), while both are installed there. The SDK's `fetchPlugin` sends it
     to `<api.url><path>`, and `verifyPluginCall` gives the plugin read a `PluginMember` with
     `userId` `plugin:<caller>`. The scope prefix, the typ, the claims and the codes
     `READ_NOT_APPROVED`, `PLUGIN_NOT_INSTALLED` and `PLUGIN_UNREACHABLE` are the contract.
     The manifest's `dataOutputs` (`PluginDataOutput`: `key`, `label`, `unit`, `permission`,
     `fields`, in `packages/contract/src/pluginDataOutputs.ts`) are numbers per team member the
     plugin works out for other plugins' UIs, listed by `plugins.list`. A UI calls
     `POST <api.url>/dataOutputs/<key>` with the member's session token and `DataOutputRequest`,
     and reads a `DataOutputAnswer` (`src/dataOutputs.ts`): money in the currency's smallest unit,
     what names no member as `unassigned`, and `limited` when the member may not see all of it.
     The output's `key`, its `fields`' keys, the path and both shapes are the contract; another
     plugin saves them with the numbers it took.
     The manifest's `search` (`PluginSearchSource`: `label`, `path`) adds groups to global search:
     web calls `GET <api.url><path>?q=<text>&limit=<n>` with the member's session token and
     expects `PluginSearchResults` (`{ data: [{ id, title, subtitle?, recordType?, path? }] }`,
     `src/values.ts`); a hit opens in the side panel by `recordType`, else at `path`.
     The assistant, made agents and MCP clients offer the routes of the `member` document in
     the manifest's `api.docs` (`apps/api/src/modules/apiTools/pluginDocument.ts`): core reads
     `<api.url><path>`, names each route `<plugin>:<operationId>` and calls it under the
     document's server, on `api.url`'s origin, with the member's session token and no step in
     between. A route that is not a GET changes data, unless its route sets
     `spec: readsByPost` (`x-erxes-reads` in the document); after a call to one, web reads the
     page's data again. A route whose input or answer names a credential is never offered. A
     route whose permission middleware the SDK's `checksPermission` wraps lists those permissions
     in `x-erxes-permissions`, and is offered only to a member or key holding one of them. A
     route that moves money names the input fields that hold its amount and currency with
     `spec: carriesAmount({ amount, currency })` (`x-erxes-amount`) and refuses a call whose
     amount or currency isn't the real one, so an agent's limit can count it. A route's
     `operationId`, method, path, `x-erxes-reads`, `x-erxes-permissions` and `x-erxes-amount`
     are the contract;
   - import and export (`packages/contract/src/pluginTransfer.ts`,
     `apps/api/src/modules/transfer/pluginTransfer.ts`): the manifest's `transfer` names record
     types (`<plugin>:<record>`) with their `columns` and an `exportPermission` and
     `importPermission` from its own `permissions`. Core's transfer runs them like customers:
     `transfer.types` lists them for members who hold a permission while the plugin is installed
     and active, and the file, the mapping, the check, the jobs and the history stay core's
     (Contacts › Settings › Import & export). Core POSTs `PluginExportRequest` (a page after
     `cursor`, answered `PluginExportPage`) and `PluginImportRequest` (a batch of rows, `dryRun`
     for the check, answered `PluginImportResult`; a type's `batchStart` column keeps the rows
     below a filled one in its batch), signed with an `erxes-core-transfer+jwt`
     token over the body's digest and checked by `verifyCoreTransfer`. A plugin's imports can't
     be undone. A plugin page shows erxes-ui's `Import` and `Export` (web registers them with
     `setTransferButtons`); `Export` sends the selected rows as `query.ids`, else the list's own
     filter as `query.params`, which the export request hands the plugin as they are. The
     shapes, the token `typ` and the two paths are the contract;
   - segments (`packages/contract/src/dataPluginFields.ts`, `apps/api/src/modules/views/pluginViews.ts`):
     the manifest's `fields` (`PluginFields`: `code`, `contentType`, `label`, `type`, `options`)
     become read-only Data Extensions fields of each organisation that has the plugin, with
     `plugin` set and the code as key (`syncPluginDataFields`). The plugin writes their values
     quietly with `dataValues.setPluginValues` (scope `fields:write`), and members filter
     (`subject.data.<code>`, unless `filterable: false`), sort and save views by them while the
     plugin is installed there with `fields:write`; a job with `onInstall`
     runs once when an organisation installs the plugin or approves its scopes, and where it is
     installed when a version first declares the job, 50 organisations a minute; a plugin's
     filter fields come with `group: 'plugin'` and its title in `groupLabel`. With `views:read`
     a plugin lists the shared views (`views.list`) and asks which records one matches now
     (`views.matches`). The field shape, the codes `PLUGIN_FIELD` and `VIEW_NOT_SHARED`, and
     "a personal view never matches" are the contract;
   - relations (`packages/contract/src/pluginRelations.ts`, `apps/api/src/modules/views/relationFilter.ts`):
     the manifest's `relations` name a view `<plugin>_*` its role owns and grants to
     `erxes_core_reader`, with `record_id` and a column per field. Contact lists get
     `subject.related.<plugin>.<key>.count` and, per number field, `sum`/`avg`/`min`/`max`
     (`min`/`max` per date field), or the field's own `measures`, as filter fields with
     `relation`, and a rule on one may carry `where` on `subject.<field>`; a `product` field holds
     core product ids and picks products. No related rows count 0 and total 0, so "fewer than 3" includes
     them. Core reads only a view the plugin's role owns and has granted; otherwise the rule is
     `INVALID_FILTER`. The path shape, the view's columns and the measures are the contract;
   - Data Extensions objects (`apps/api/src/modules/dataExtensions/nativeSources.ts`,
     `apps/api/src/modules/dataExtensions/pluginValues.service.ts`): the manifest's `objects` are
     record types members add fields to wherever the plugin is installed (an owner may disconnect
     it in Settings › Data model › Connected plugins). Each names a view its role
     owns and grants to `erxes_core_reader`, with `id`, a column per own field and
     `custom_fields jsonb`, where the plugin keeps the added fields' values by field id
     (a relation's target id, or ids for a many-to-many). The plugin checks a patch with
     `dataValues.check` before it saves, and core reads the values from the view for
     `dataValues.get`, formulas and rollups. The view's columns, the map's shape and the check
     are the contract;
   - Module Federation: `SHARED` in `packages/ui/src/federation.ts` lists the singletons the host
     provides, and plugins declare them with `import: false`. A plugin's `./config` exports
     `CONFIG` (`name`, `path`, `icon`, `page`, `modules`, `checkAccess`, `recordSections`, `recordTypes`,
     `relationTabs`, `recordExtensions`, `settings`, `integrations`, `dashboardWidgets`, `assistantAgents`, `onboarding`, `floatingWidget`), and its first module
     renders under `/<path>/*`. `page: false` is a plugin with no page of its own: no app tab,
     apps-menu entry or route (`pluginApps` in `apps/web/src/modules/plugins/pluginConfig.ts`),
     its `recordTypes` and `settings` left out, its other parts drawn as usual; left out, it keeps
     its apps. A page under `/<path>/print/` opens in its own tab to print, and the app tab never
     returns to it (`apps/web/src/modules/navigation/useAppTabs.ts`); a report there is a
     `ReportPageContainer`. On paper every page prints without web's top bar, side panels or
     assistant (`apps/web/src/modules/app/MainLayout.tsx`).
     `settings` (`{ path, label, icon? }`, each `path` under `/<path>/`) are the
     plugin's own settings pages, drawn in its layout; core's settings sidebar links each plugin
     once, to its first page, else to its record type's Data model fields, in "Plugin settings"
     (`apps/web/src/modules/settings/components/SettingsSidebar.tsx`). `integrations`
     (`TPluginIntegration`: `key`, `icon`, `tabs` of `{ value, label, component }`) give the
     icon and tabs of the integrations the manifest's `integrations` declare (`PluginIntegration`
     in `packages/contract/src/integrations.ts`: `key`, `name`, `summary`, `category`,
     `countries`, `permission`, one the manifest declares, else 400 `UNKNOWN_PERMISSION`).
     `integrations.list` lists them next to core's with `plugin` set, for members with
     `integrations.manage` and that `permission` while the plugin is installed, with the state
     the plugin reports by `integrations.report` (`PUT /integrations/{key}/state`, the SDK's
     `reportIntegration`; 404 for a key its manifest doesn't declare). Its page is
     `/settings/integrations/<name>.<key>`: core draws the header and tabs (`?tab=<value>`), each
     tab's `lazy` component its content (`apps/web/src/modules/settings/integrations/catalog.ts`).
     Renaming its key or a tab's value breaks links to it and drops its reported state.
     `dashboardWidgets`
     (`TDashboardWidget`: `name`, `title`, `icon`, `preview`, `size`, and the `component` core
     draws as the tile's body under its title) join core's home dashboard catalog under the
     plugin's name; a placed tile is saved as `<name>:<widget name>`
     (`apps/web/src/modules/home/dashboard/widgets/homeWidgets.tsx`), so renaming one drops it
     from members' dashboards. `floatingWidget` is one component web mounts once beside the app
     shell, on every page, and keeps across navigation, inside the providers pages get and its own
     crash boundary (`apps/web/src/modules/plugins/PluginFloatingWidgets.tsx`), in the
     bottom-right corner above the page. `recordSections` are drawn in core's customer and
     company panel (`apps/web/src/modules/plugins/PluginRecordSections.tsx`).
     For `recordTypes` (`<name>:<thing>`) core draws the side panel and the plugin fills slots:
     `Title`, `Actions`, `Detail`, `tabs`, `New`, with `detailPath(id)` under `/<path>/` as the
     expanded page (where the plugin renders erxes-ui's `RecordPage`), `contacts(id)` for
     relation tabs and `activity` for core's timeline
     (`apps/web/src/modules/plugins/PluginRecordView.tsx`). A tab shows in the panel and on the
     page, or on one only with `expandedOnly` or `panelOnly`; the page opens on `pageTab`, one of
     the type's tabs, else on Activity. A type's `dataFields`
     (`TRecordDataFields`: `type` as `<name>.<thing>`, `values(id)` query options of the record's
     `custom_fields` by field id, `save(id, patch)`, and `limits` with `appliesTo(id)`) let
     members edit its Data Extensions fields: core keeps their definitions (`dataFields.list`,
     `dataFieldGroups.list`; Settings › Data model at `/settings/data-model/fields/<plugin>.<type>`),
     draws them under their groups in a Fields tab, and the plugin keeps the values, checking a
     patch with `dataValues.check` (its own types only, with the record's `appliesTo`) before it
     saves. Without `dataFields` the tab shows them read only, from the plugin's view. `relationTabs` show on the
     record types their `hosts` name (`core:customer`, `core:company`, a plugin type with
     `contacts`), and on customers and companies when they name none
     (`apps/web/src/modules/plugins/PluginRelationTabs.tsx`). `recordExtensions`
     (`TRecordExtension`: `name`, `hosts` of plugin record types, `title`, `icon`, `Detail`, `New`,
     `Card`) are a plugin's sections on another plugin's records: the host type's plugin draws them
     where it wants, on its Detail slot with erxes-ui's `RecordExtensions`, in its `New` slot with
     `useDraftExtensions(type, defaults, contacts)` and on its cards with `RecordCardExtensions`.
     `hosts: 'all'` puts one on every record: core draws its `Detail` under each plugin record's
     Detail and on customers and companies (`EveryRecordSections` in
     `apps/web/src/modules/plugins/PluginRecordSections.tsx`), and a host's `RecordExtensions`
     leaves it out, so it shows once; its `New` and `Card` go where hosts place them. The host
     `core:agent` is a made agent's page in Home › AI team
     (`apps/web/src/modules/settings/agents/AgentPluginParts.tsx`): an extension's `Detail` shows
     under Setup and a `relationTabs` entry with that host is a tab, each given the agent's id as
     `contentId` (no contacts). A
     host may share the record's or the draft's customer and company as `contacts`
     (`TRecordExtensionContacts`), with an `onChange` that lets a section set them. A draft section
     gets the opener's `defaults` and sets its save on its `ref` (`TDraftExtensionProps`,
     `useImperativeHandle`); the host awaits the hook's `save(id)` once it saved the record, which
     runs every section's save and toasts each that fails. A `Card` is a line of text on the card
     (a click on the card opens the record), left off the card when it crashes, and reads its data
     in batches (`apps/web/src/modules/plugins/PluginRecordExtensions.tsx`). A section's `name` and
     the props are the contract. `assistantAgents` (`TAssistantAgent`: `key` of a manifest
     `agents` entry, `icon`, `Card` with `TAssistantAgentCardProps` `agentKey`, `instance`,
     `threadId`) are how core's one assistant chat draws that agent's conversations: its icon
     tile, the manifest's `name` and `summary` and the plugin's title as a badge on its tab,
     history row and header, the `Card` pinned above the transcript (hidden when it fails), and no
     model picker. erxes-ui's `assistantAgentPath({ plugin, agentKey, instance })` is
     `/assistant?agent=<plugin>.<key>&instance=<id>`, a blank chat bound to the agent; its first
     message starts the thread. While the plugin is off, uninstalled, or lacks `agents:run`, the
     transcript stays and one line replaces the composer
     (`apps/web/src/modules/assistant/chatAgent.ts`). The starter's helper is the example: an
     item's "Ask helper" opens it and its card shows the item
     (`packages/create-erxes/templates/base/ui/src/modules/helper/Helper.tsx`). The `key`, the
     props and the path are the contract. `onboarding` (`TPluginOnboarding`: `roles`, at most two,
     `businessKinds`, at most one, and `goals`, at most two, each `{ key, label, hint?, icon? }`)
     puts the plugin's cards first on the onboarding questions: `roles` for members who hold one of
     its permissions (its apps when it names none), `businessKinds` for the owner, `goals` for both. The label is the answer core saves. A goal opens the plugin's first app, and a role or
     business of the plugin preselects it
     (`apps/web/src/modules/onboarding/setup/goalChoices.ts`). web validates these and `dashboardWidgets` when it
     loads the config (`apps/web/src/modules/plugins/pluginConfig.ts`), as it does `integrations`, and drops a malformed
     entry. Core shows the config's words (the app's name, `title`s and `label`s) through
     `usePluginText` (`apps/web/src/modules/plugins/pluginText.ts`): the i18n namespace is the
     plugin's `name` and the key is the English text, which shows when no translation is there.
     The manifest's `translations` (`PluginTranslations`, `packages/contract/src/pluginTranslations.ts`)
     add words to that namespace per language, for what core shows from the manifest (the title,
     activity and timeline labels) as well as from the config. A notification is read in the
     member's language the same way when the plugin sends `data.text` (`NotificationText`,
     `packages/contract/src/pluginTranslations.ts`): the English title and body with their values left
     out, which are the keys, and the values
     (`apps/web/src/modules/notifications/notificationText.ts`). Its `title` and `body` stay ready
     to read in English, for email. An event's `notify` takes the same as `text`. A slot's props (`TRecordSlotProps`, `TRelationTabProps`) are the contract: a new
     optional slot or prop is additive, a renamed one a break. erxes-ui's `useOpenRecord` and `ContactLink` open records and drafts
     through the `RecordOpenerProvider` web mounts, so the panel's URL stays core's own. `open`'s
     `tab` (a type's tab `value`, `detail` or `activity`; anything else opens the default) and a
     record page's address key `tab` are the contract. erxes-ui's
     `RecordTimeline` and `RecordPage` render what web registers at startup
     (`apps/web/src/bootstrap.tsx`). erxes-ui's `ListFilter` draws core's filter bar itself, in
     web or outside it; its props (`TListFilterProps`, `TListFilterField`) and
     `useListFilterParams()`'s address keys (`advanced`, `searchValue`) are the contract, and its
     `member` and `tags` fields read through the `members` and `tags` query options the plugin
     passes; a field's `groupLabel` lists it under that heading. A plugin list keeps saved views by giving `ViewBar` and `ListFilter` its record type
     (`recordType="sales:deal"`): web provides the tabs and the save through `ListViewsProvider`,
     core stores the view (`views.recordType` takes `<plugin>:<record>`), and the plugin's API
     applies its filter. The prop, the address key `view` and that type's shape are the contract.
     The prop's type (`TCheckedListType`) fails the plugin's type check on a type core can't
     store (`sales:sale-return`, or one typed only as `string`), and web shows such a list with
     "All …" alone and names the type in the console.
     `DisplayMenu` and `useListDisplay` take built-in displays and the list's own
     (`TListDisplayOption`: `key`, `label`, `icon`), and keep the chosen key per `list` in the
     browser: a list's name and its displays' keys are the contract.
     The API compiles the filter with `compileFilter` from `@erxes/plugin-sdk/filter`, the
     compiler core's own lists use (`apps/api/src/modules/views/recordFilter.ts` adds core's
     Data Extensions fields, tags and lookups on top). A field type or operator it accepts is the contract,
     and so is its 400 `INVALID_FILTER`.
     Core has no GraphQL and doesn't provide `@apollo/client`, so a plugin UI that declares it
     shared with `import: false` fails to load. A library goes in `SHARED` when erxes-ui hands
     plugin code its context or store: `nuqs` (web's `NuqsAdapter`) and `react-hook-form`
     (erxes-ui's `Form`). `recharts` is not shared, since sharing it would add its 145 kB to
     every web route: erxes-ui's `ChartContainer` takes nothing from recharts, and a plugin's
     chart from its own copy sizes itself with `responsive`.
2. Classify it. The packages are prereleases on npm's `v2-next` dist-tag (`0.1.0-v2.N` for the
   contract and SDK, `4.0.0-v2.N` for `@erxes/ui`); this policy holds from each one's first
   stable release.
   - Additive is a minor version: a new procedure, optional input field, output field or error code.
   - A breaking change is a major version: removing or renaming a procedure, path or field, making
     an input required or stricter, changing a field's type or meaning, reusing an error code.
     The old shape stays next to the new one, marked deprecated in the summary, for at least one
     minor release. An HTTP breaking change goes under `/core/v2`.
3. For the contract, diff the OpenAPI document from before and after the change
   (`packages/contract/AGENTS.md` says how to write both): every removed path,
   removed field or newly required field is a breaking change.
4. For federation, keep shared names and exported symbols: a removed `erxes-ui` export breaks
   plugin UIs at runtime, not at build time. `packages/ui/exports.txt` lists both, and
   `pnpm check:generated` fails until it is regenerated, so a removed line in its diff is a
   breaking change. Search the plugin repos (the HR plugin first) for a symbol before removing it.
   A new export needs a doc comment: `node tools/ui-exports.ts` fails without one, and its first
   sentence is the export's line in `packages/ui/CATALOG.md`, which ships in erxes-ui.
5. Check a consumer: load the HR plugin UI in web with `PUBLIC_PLUGINS=<remote>@<remoteEntry url>`
   (`.agents/skills/verify-feature/SKILL.md`), or call the changed procedure with a token from
   `POST /core/v1/plugins/token`, or through `@erxes/plugin-sdk`'s `createCoreClient`.
6. To release `@erxes/core-contract`, `@erxes/plugin-sdk` and `@erxes/ui`, bump their `version`
   in a PR, then run `.github/workflows/release.yml` (by hand, or push a `v2-*` tag). It publishes
   each version not yet on npm under `v2-next` only; `@erxes/ui` 3.x from old erxes owns `latest`
   and `next`.

Done when `pnpm check:generated` passes, the handoff names the versioning decision (additive or
breaking change, and the deprecation plan for a break), and a consumer was checked.
