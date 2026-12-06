# `frontline_ui` Plugin Guide

## Identity

- **Plugin:** `frontline`
- **Project:** `frontline_ui`
- **Layer:** `Frontend UI`
- **Path:** `frontend/plugins/frontline_ui`
- **Last synchronized:** `2026-11-23`

## Scope

### Owns

- The `frontline` navigation group and settings navigation registered through
  `src/config.tsx`.
- Inbox surfaces: conversation list, conversation detail, message input, the
  inbox navigation sub-groups, response templates, and integration
  configuration screens.
- Channel settings (list, the channel workspace with members, pipelines,
  forms, surveys, response templates and integrations) and channel forms.
- The `Move to channel` action on every channel-owned resource: integrations,
  ticket pipelines, forms, surveys and response templates.
- Integration connect/detail UIs for Mail, Facebook, Instagram, Discord, Telegram,
  calls, Call Pro, and the erxes messenger.
- The mail conversation surface: the threaded reader, its compose box, the
  quoted-content toggle, the sandboxed email body renderer, and delivery state
  and resend.
- The mail conversation's AI draft cards: every pending draft an automation left
  for the conversation, each with Send, Edit and Delete.
- The mail channel's **Bring your own Cloudflare Email Routing & Sending** section
  in Integrations config: paste an API token,
  pick one of that account's domains, watch the fourteen provisioning steps, and
  repair, update or disconnect afterwards. The connected card also reports whether
  replies leave through that account and, when they do, its sending quota.
- The mail inbox's four-step add wizard — basics, receiving, sending, done — and
  the matching edit dialog. The sending step names the domain replies will leave
  from and takes the sender display name, or blocks with the reason when neither
  the workspace's Cloudflare account nor the deployment's can sign. A preview
  renders the exact `Name <address>` recipients will see.
- The mail inbox's delivery check: a button in the integration dialog that runs
  `mailCheckConnection` and reports whether inbound mail reaches this workspace,
  naming the tenant and the endpoint the worker delivers to.
- Ticket UI: pipelines, statuses, ticket boards and detail, plus the legacy
  ticket surface. Ticket detail actions use a compact, accessible icon-only
  trigger while retaining archive, subscription, and delete menu actions.
- Forms UI: form builder, preview, and submissions.
- Surveys UI: per-channel survey management inside channel settings (list, the
  step-based create/edit wizard, archive, remove), the results board and the
  create wizard on the main `frontline/surveys` route, and the composer dialog
  that posts a saved survey into a messenger conversation.
- Knowledge base UI: a topic tree group in the main Frontline sidebar on every
  knowledge base page —
  each topic collapses open to its categories (nested by parent, with article
  counts, actions behind a `...` menu) — and, per topic, the `articles`, `categories` and `kbsettings`
  routes: record tables with inline editing, filters, command bar bulk delete,
  and topic, category and article record panels. A topic's embed script opens as
  a dialog from its `kbsettings` page.
- Help Center UI: the `/frontline/helpcenter` record table over client portal
  configs, its filter bar and command bar, its inline-editable name cell and its
  website / knowledge base topic / ticket channel / pipeline / status selects,
  and the
  help center record panel (General, Appearance, and — when editing — Embed and
  Domain), which is
  the only place a help center is edited. Its **Forms** card, shown only while the ticket
  switch is on, has its own channel select and a multi-select of that
  channel's forms (`formChannelId` / `formIds`); its **CMS** card multi-selects
  the content CMSes whose posts the site lists as announcements
  (`cmsConfigs`). Both
  tabs read `helpCenterConfig` and write `helpCenterConfigUpdate` — never a
  knowledge base operation.
- Call UI: call index, detail, and statistics pages.
- Report screens for the frontline plugin, including the default chart catalogue
  and the saved charts board built on top of it.
- Automation remote entries under `src/widgets` for facebook, instagram, inbox,
  discord, telegram, mail, form, knowledgebase, and ticket — trigger forms, action forms, node
  configuration content, bot management, and execution history renderers.
- Telegram automation (`widgets/automations/modules/telegram`): trigger form
  (chats: private only by default or private and groups; keyword filter) and
  "Send Telegram Message" action form (required text with placeholders);
  translations under `widgets.automations-telegram`.
- Notification, relation, activity, and floating widgets exposed to the host.

### Does not own

- Any server contract. GraphQL schema, resolvers, and Facebook Send API
  behavior live in `frontline_api`.
- The automation builder canvas, sidebar, and node plumbing — owned by `core-ui`
  and consumed through `ui-modules` remote-entry prop types.
- Shared primitives — consume `erxes-ui` and `ui-modules`; never fork them or
  import Radix directly.
- The `frontline` i18n namespace JSON, which lives in
  `backend/gateway/src/locales/{en,mn}/frontline.json` (gateway-owned).
- Other plugins' modules or state.

## Current Capabilities

- Inbox automation remote entry routes `frontline:inbox.handoffs.create` to
  `HandoffActionForm` (assignees via user placeholders, pause minutes, blank = 30) and `HandoffActionConfig`; other inbox actions keep the Messenger message
  form. New copy uses `t(key, default)` because frontline strings live in the
  gateway locales.

- Form automation remote entry routes `frontline:form.links.create` to
  `CreateFormLinkActionForm` (form picker reusing `SelectTriggerForm`, days
  valid, blank = 30) and `CreateFormLinkActionConfig`. Ticket detail shows
  `TicketFormResponses` from `getTicket.formResponses` (hidden when empty).
- Ticket detail description editor reads its content once;
  `hooks/useSyncTicketDescription.ts` pulls a description written elsewhere
  (automation, another user, via `ticketChanged`) into the editor unless it is
  focused or holds an unsaved edit, and marks that change so the debounced
  save does not write it back. Our own saves are recognised by the sent value.
- Ticket SLA: pipeline settings tab `sla` (`pages/PipelineSlaPage.tsx`,
  `pipelines/components/sla/PipelineSlaPolicy.tsx`, form in
  `pipelines/hooks/usePipelineSlaForm.ts`) edits `slaPolicy` through
  `updatePipeline`; ticket detail shows `TicketSlaStatus` (due, met, warned,
  breached per clock, `hooks/useTicketSlaStatus.ts`). The ticket automation
  remote entry routes the "Ticket SLA" trigger to `TicketSlaTriggerForm` /
  `TicketSlaTriggerNodeContent` (clock and phase choices).

- Home dashboard tiles: every report chart (conversation open/resolved/source/
  tag/responses/list, ticket status summary/date/source/tags/custom
  properties/list, Facebook activity/posts/bots) can be placed on the core home
  dashboard. Placing one asks for a date preset, the chart's filters (source and
  channels for conversations, channels and pipelines for tickets, Facebook pages
  for Facebook) and, where the chart has a type switch, its chart type. The tile
  title names the chart and the date preset; "Open report" goes to the matching
  report page. Inside a tile the chart draws no header: its filters, chart type,
  save/remove, export and Facebook sync controls stay on the report page.

- Knowledge base article, category and topic creation/editing use shared record
  panels with explicit Save, scoped in-memory drafts, independent placement
  history and a supported Activity empty state. Save waits for media uploads;
  failed uploads release the pending operation and keep existing media intact.
  The article record panel adds a Media tab beside Detail and Activity for
  image, attachment, and PDF uploads; Detail and Media expose Save/Cancel
  for the same article form and share its validation and upload guard. The
  required Knowledge Base label is truncated to one line with a tooltip.
  Knowledge base panel selects
  (topic, category, parent category, icon, status, language, reaction choices)
  use borderless panel triggers: `variant="table"` on `SelectKbTopic`,
  `SelectKbCategory` and `IconPicker`, `PANEL_INPUT_CLASS_NAME` on `Select`
  triggers. Summary and Content follow the panel description style: an
  `IconAlignLeft` label and a borderless field that fills on hover. Detail
  places the Summary and Content editors after publishing controls; on the full-screen page they move into a
  right-hand Content tab (the default tab) and render full width only in that
  tab. The panel's expand button opens the
  article's full-screen page (`/frontline/knowledgebase/articles/:articleId`,
  or `/frontline/knowledgebase/:topicId/articles/:articleId` when opened from a
  topic's article list). Saving there keeps the user on the article, Cancel
  clears the retained draft and remounts the form in place, invalidating pending
  uploads, and deleting the article returns to its
  topic's article list. The page breadcrumb links Knowledge Base, the topic
  and Articles, and ends with the article title. Its header end holds the same
  `KbRecordActions` menu as the panel (Duplicate, Delete) followed by the
  public minimize button (`RecordSidePanel` `minimizeTo`), which returns to
  the topic's article list with the article open in the side panel. The
  article's topic is resolved by `useArticleTopicId` (its own `topicId`, else
  its category's first topic) for the panel, page breadcrumb, minimize target
  and duplication alike.
- Help Center creation/editing uses the shared record panel, retaining General,
  Appearance, Embed and Domain behavior with scoped in-memory drafts, confirmed
  create continuation and full-config conflict confirmation.
- Channel/member editors, pipeline settings sections, ticket status and
  messenger ticket configuration editors, response templates and form
  submissions open in the shared record panel. Form fields use a local panel
  that retains the form-builder provider.

- Integration creation and editing open `frontline:integration` records through
  the shared side panel. The panel supplies title, actions, Detail and Activity
  views while reusing the provider forms and mutation hooks. Provider fields and
  wizard progress survive Activity, other records, and reopening through typed
  memory drafts scoped by user, record, provider, and channel. Cancel retains
  the draft; acknowledged edits, completed creates and deletion clear the affected
  drafts. Messenger refreshes untouched fields from server defaults and retains
  values only after a user edit; its wizard step survives Edit → Add → Edit. Discord
  tokens stay in memory. Messenger keeps its existing preview storage contract
  while preserving each record and create context in separate memory snapshots.
- Pipeline → Properties has a **Create form** card: a preview of the rows and
  "Edit layout", which opens the shared `LayoutEditor` drawn like the
  new-ticket form (`TicketCreateFormHeader`/`Footer`, chips via
  `TicketLayoutChip`) with a **Fields** side panel
  (`TicketLayoutFieldsPanel`). In the panel the checkbox puts a field on this
  pipeline's form; "Turn on" and the Required switch edit the Settings →
  Properties rules in place (`frontlineTicketSystemFieldEdit` /
  `frontlineTicketFieldEdit`), so nothing needs a page switch; "New property"
  opens `PropertyAddSheet` and places the new field turned on. Fields saved
  with a type the form cannot render are flagged "Unsupported type" and never
  shown. A placed field that Settings → Properties hides on detail
  (`isVisible: false`) gets a "Hidden in detail" badge; the editor never
  changes that rule. Reset clears the layout back to
  `DEFAULT_TICKET_CREATE_LAYOUT`. It is the only card on the page; there is no
  detail selection.
- The tickets Sort control names the active order on its trigger ("Sort:
  Created"), marks the selected field and direction, and offers newest or oldest
  first. Field and direction live in `localStorage` (`ticketSort`,
  `ticketSortDirection`), not in the URL. A ticket arriving by subscription is
  inserted in the active order; one that sorts past the loaded rows waits for its
  page.
- Tickets sidebar channel and pipeline rows show a hover ⚙ link to their
  settings (channel detail / pipeline General tab), and the new-ticket footer
  shows "Edit form" to the selected pipeline's Properties tab. Both appear
  only when `useCanManageChannels` allows the channel: owner, or the
  channel's `admin` member — the rule `channelUpdate`, `updatePipeline` and
  `removePipeline` enforce.
- The tickets table has a read-only **Status changed date** column, shown as a
  relative time with the exact time on hover, and the ticket detail has the same
  date as a locked chip. The update mutation returns `statusChangedDate`, so both
  change as soon as a status moves. A ticket that never moved shows its creation
  moment, because the API defaults `statusChangedDate` to it; a missing value
  shows "Not specified".
- The new-ticket record panel renders name, channel/pipeline/status and description
  fixed, and the selected pipeline's `createLayout` rows between them
  (`useTicketCreateLayout`): system chips via `TicketCreateSystemField`,
  properties via `PropertyFormField`. Property logic hides cells; required
  system fields, properties and description block Save with a toast and a red
  ring. Only shown properties are sent as `propertiesData`.
- Inbox icon-only controls carry their own names: select-all and row checkboxes,
  filter, layout, refresh, the conversation back arrow and the right rail tabs.
  `SideMenu.Trigger` only uses `label` for its tooltip, so the rail passes
  `aria-label` as well.
- The conversation header shows a warning badge "+N same email" when other
  customers hold exactly the conversation customer's email (primary or listed).
  Its popover lists them (links to `/contacts/customers?contactId=`) and
  "Review and merge" opens `/contacts/customers?searchValue=<email>`, where
  core's existing merge runs. Nothing is merged automatically.
- AI knowledge source selector (`widgets/automations/modules/knowledgebase`):
  a topic/category tree above the article list. Checking a topic or category
  sends `config.topicIds` / `config.categoryIds` (hand-picked articles move to
  `config.articleIds`) so the source is indexed whole and filtered, including
  articles filed there later; with no rule, articles stay plain source ids.
- Ticket automation forms: **Create ticket** has an attachments (conversation
  media ids) field.
- Ticket automation forms: **Ticket status changed** trigger picks channel,
  pipeline and optional `toStatusIds` (`TicketStatusChecklist`); its node shows
  the pipeline and status count. Routed by relation type `statusChanged` in
  `TicketRemoteEntry`.
- Pipeline → Ticket statuses has **Create automation**: a dialog of the
  pipeline's statuses (all picked by default) creates a draft through
  `FrontlineStatusAutomationAdd` (`automationsAdd`) — the status-changed
  trigger plus one `split` whose options match `statusId` per picked status,
  branches left empty — and opens `/automations/edit/:id`. All statuses picked
  saves `toStatusIds: []` (any move). Seed shape lives in
  `status/utils/statusAutomationSeed.ts`; no segment is created.
- Ticket and note attachments group by type prefix, so bare conversation types
  (`image`, `audio`, `file`) render like MIME types; audio plays inline. Media
  at an external URL (not `read-file`) — what a customer sent — stays covered
  as "Sent by customer · not reviewed" until someone chooses to show it.

- Telegram setup derives its public address from `REACT_APP_API_URL` and the
  existing `/pl:frontline` gateway route. Local/non-public API addresses require
  an explicit HTTPS tunnel; custom deployments can override the address.
  Existing connections retain their registered callback. Connection names are
  optional and default to the verified bot's name. Create/edit preview the
  generated callback URL. Bot
  health/webhook actions, chat/topic labels, quotes, polls, media, edits,
  observed reactions and safe link cards integrate with the existing inbox.
- Telegram Disconnect remains available after a webhook status failure. It
  reports local deactivation separately from unconfirmed provider cleanup and
  refetches active setup/integration queries; status errors remain inline.
- Integrations config (`/frontline/settings/config`) uses the channel
  workspace layout: a `Providers` rail (`IntegrationConfigNav`, built on the
  shared `WorkspaceRail` and `IntegrationNavLink`) beside one provider pane at
  `/config/:provider` — `facebook`, `instagram`, `telegram`, `call`, `mail`.
  `useConfigProviders` is the catalogue; Facebook and Instagram are hidden for
  SaaS organizations, and an unknown or hidden provider redirects to the index,
  which opens the first available one. Each pane shows the provider logo, title
  and a one-line purpose above the provider's own config component
  (`FacebookConfigUpdate`, `InstagramConfigUpdate`, `TelegramConfig`,
  `CallConfigUpdate`, `MailConfigUpdate`); there are no collapsible wrappers.
  Mail onboarding and `MailSendingRequired` link straight to `/config/mail`.
- Integrations config includes a Telegram section with setup instructions and
  links to personal and team inbox settings. Each bot is configured through
  the shared integration record panel; no workspace-wide bot credentials are
  duplicated on the config page.

- The Erxes Messenger Message trigger form has an optional messenger picker
  (`SelectErxesMessenger`, saved as `config.integrationId`); empty means every
  messenger. The trigger node shows the chosen messenger or "All erxes
  messengers".
- Every colour field in the help center form and the knowledge base topic
  drawer carries a **Default** reset beside its label, showing the colour it
  would return to and hidden while the field already holds it. The help center
  reads each default from `DEFAULT_HELP_CENTER_STYLES`, so a colour changed by
  hand is always one click from what a new help center ships with.

- The automations widget answers built-in template prerequisites: the
  `templateRequirement` component type resolves `frontline:tickets.status` by
  reusing `TicketStatusPropertyInput`, which asks for the channel, pipeline and
  status together and already clears the ones below when a choice above them
  changes. It reports `{ channelId, pipelineId, status }` upward only once a
  status is picked — there is no separate readiness call, and a half-made
  choice leaves the install closed. `frontline:facebook.bot` is answered by
  `FacebookTemplateRequirement` (facebook module) with `FacebookBotSelector`;
  the answer is the bot id a Messenger trigger's `botId` takes. With no bot it
  offers connecting one in a new tab and reloads the list on window focus, so
  the wizard keeps its answers. Up to six bots show as cards
  (`TemplateRequirementOptions`) with "Connect another page" in a new tab, since
  connecting signs in to Facebook and the bot form needs the bots page panel;
  more use `FacebookBotSelector`. The only bot, or one that appears after the
  list reloads, is picked (`useTemplateRequirementOptions`). It names the
  chosen bot as `bot · page` through `onLabel`.
- The Facebook and Instagram execution history names link "See Conversation"
  to the inbox with `target.erxesApiId`; a run without it (from before the
  trigger carried it) shows no conversation link rather than a wrong one.
- The Facebook remote entry edits and summarizes
  `frontline:facebook.customerMessages.create` with the Messenger reply form
  and node content (`customerMessages` beside `messages`).

- Polls are split across two routes, mirroring how forms are laid out.
  `frontline/settings/channels/:id/polls` manages the channel's polls: the
  settings breadcrumb resolves to `Channels / <channel> / Polls` and carries the
  `Create poll` button on the right, the sub-header holds only the status/search
- A form can be created from the plugin's own forms page, not only from a
  channel's settings. `frontline/forms` carries a `Create form` button on the
  right of its `PageHeader` (and in the empty state) that opens the same four
  step wizard on `frontline/forms/create`. There is no channel in the URL there,
  so the wizard's General step decides it: `channelId` is required by
  `FORM_GENERAL_CREATE_SCHEMA` when neither a `formId` nor a channel `id` param
  is present, and `useFormMutate` reads the picked channel out of the setup
  state. Cancelling or finishing returns to `frontline/forms`; the settings flow
  (`frontline/settings/channels/:id/forms/create`) still returns to the
  channel's forms page.
- Inside a channel's settings (`:id` param present) the General step hides the
  Channel field and the form is always created in that channel:
  `useFormMutate` prefers the route's channel over the persisted setup state,
  so a stale draft can never redirect it to another channel.
- The wizard's submit button (`FormMutateLayout`) reads `Create form` /
  `Creating form...` or `Update form` / `Updating form...` from the `formId`
  param alone, never the channel `id`, so both entry points label create and
  edit the same way.
- The `frontline/forms` sidebar Channels group (`ChooseChannel`), the
  sub-header's channel filter (`FormChannelFilterView`, in place of the shared
  `SelectChannel.FilterView`) and the sidebar Tags group (`ChooseFormTag`,
  under Channels) show a form count next to each entry. Channel names come from
  the `frontlineFormsChannelList` query (`getMyChannels`) through
  `useFormsChannelList` (its rows are `IFormsChannel`), not `GET_MY_CHANNELS`;
  every count comes from `useFormsFilterCounts`, which calls `formsTotalCount`
  with the URL's `channelId`, `tagId`, `status` and `searchValue` and reads its
  `byChannel` and `byTag`. A count never reacts to a pick in its own group, so
  choosing a channel or tag never zeroes the others: channel counts ignore the
  channel and tag picks and follow only status and search; tag counts ignore
  the tag pick and follow channel, status and search. Channel and tag filters
  combine (AND) on the list.
- Tags filter `frontline/forms` only from the sidebar's Tags group; the
  sub-header filter has no tag entry. The group lists non-group
  `frontline:form` tags from `useTags` and toggles the `tagId` query param.
- Form create (`useFormMutate`), remove (`useRemoveForm`), archive/unarchive
  (row action and command bar), the Channel and Tags column edits and channel
  moves (`CHANNEL_RESOURCE_LIST_QUERIES[FORM]`) all refetch `FormsTotalCount`,
  so the counts never need a manual refresh.
- The call report's **Integrations** filter labels each option with the
  owning inbox integration's `name` from `callReportIntegrations`, falling
  back to the formatted phone only when the name is empty. Several call
  integrations can share one phone (one per queue), so a phone-only label
  shows identical rows. `deduplicateIntegrations` in
  `src/modules/report/call/utils.ts` keys by `inboxId`, merges phones and
  keeps the first non-empty name.
- `SipProvider` never lets JsSIP wait for ICE gathering to finish on its own.
  Every `newRTCSession` subscribes to the session's `icecandidate` event and
  calls its `ready()` 250 ms after the first `relay` candidate, otherwise one
  second after the last candidate, and never later than 1.5 seconds after the
  first candidate, so the answer or offer SDP leaves at once. It does not wait
  for every TURN URL: Cloudflare returns 4 to 6, and one blocked transport
  would add 1 to 1.5 seconds. Its timers are cleared when the session ends. Without this, Windows
  hosts with Hyper-V `vEthernet` or VPN adapters keep ringing 40–50 seconds
  after Answer while the browser times out on interfaces that never reply to
  STUN/TURN. Keep the early `ready()` when changing call setup.
- `SipContainer` builds `iceServers` from `callsGetConfigs`: the
  `ICE_SERVERS` code holds a JSON `RTCIceServer[]` for several TURN/STUN
  servers. Every URL must start with `stun:`, `stuns:`, `turn:` or
  `turns:`, and an entry with a TURN URL needs a non-empty `username` and
  `credential`; when the value is absent or any entry fails, the legacy `TURN_SERVER_URL` (with `TURN_SERVER_USERNAME` and
  `TURN_SERVER_CREDENTIAL`) and `STUN_SERVER_URL` codes apply. `iceServers`
  and the SIP config are memoized so `SipProvider`'s context stays stable.
  `useCallGetConfigs` polls hourly because Cloudflare TURN credentials expire
  within 24 hours and tabs and the desktop app stay open overnight; only the
  first load gates rendering, so a poll never unmounts `SipProvider`. New
  credentials apply from the next call without restarting the UA.
  A persisted `callConfigAtom` whose `inboxId` is not among
  `callUserIntegrations` reopens the call config picker.
- `SipProvider` owns one call at a time through `rtcSessionRef`, kept in
  step with `rtcSessionAtom`. A second incoming INVITE gets `486 Busy Here`
  before it touches `sipStateAtom`. `failed` and `ended` run
  `clearSession(rtcSession)`, which does nothing unless that session is the
  current one, and never call `ua.terminateSessions()`; JsSIP 3.10 emits no
  `bye` or `rejected` session events. `clearSession` resets the call fields
  of `sipStateAtom` (including `groupName`), `rtcSessionAtom`,
  `callDurationAtom`, the remote audio `srcObject` and mute/hold state, and
  refetches every mounted `CallHistories` query.
- The `registered` event fires on every REGISTER refresh, so it and
  `unregistered` leave `callStatus` and `callDirection` alone while a
  session is live. A WebSocket drop only marks the connection error: JsSIP
  reconnects the transport itself and the UA is never stopped under a live
  call. `reconnectSip({ register })` restarts the UA when idle (Reconnect
  after Turn off passes `register: true`) and only nudges the transport during
  a call.
- Remote audio attaches on the peer connection's `track` event for both
  directions, bound when the session starts or on its `peerconnection`
  event, and plays immediately. `answerCall` is guarded per session by
  `answeringSessionRef`; `useSip().answering` disables Answer until the
  session is accepted, fails or ends. A throwing `answer()` terminates the
  session with 480 and clears the guard, so a half-answered session cannot keep
  rejecting new calls with 486.
- `SipProvider` owns `callDurationAtom` (set on `accepted`, cleared at
  session end), so the trigger and in-call timers never depend on the popover
  being open. Mute and hold state come from the session's `muted`,
  `unmuted`, `hold` and `unhold` events as `useSip().muted` and `held`.
- `CallWidget` is always mounted, so it clears `historyIdAtom`,
  `currentCallConversationIdAtom` and `inCallViewAtom` when `callStatus`
  returns to `IDLE`. `useCurrentCallSession` cancels its 1.5-second
  ended/missed cleanup when a newer session update arrives or it unmounts, and
  refetches call histories on `ended` and `missed`.
- The dialpad's Call button and Enter in the number input share one handler,
  enabled while `sipStatus` is `CONNECTED` or `REGISTERED`, as
  `startCall` allows, and `callStatus` is `IDLE`, so an operator who turned off
  queue calls can still dial out. Outgoing `callAddCustomer` sends no queue name. Transfer is enabled
  only while the call is `ACTIVE` and disables its submit while the mutation
  is in flight.
- `useAddCallCustomer.addCustomer` is stable, blanks the previous caller and
  ignores any response but the latest request.
- The call widget's dialpad header carries a clear-cache icon button next to
  Pause and Turn off. After a confirm it closes the widget, resets the call
  atoms persisted in `localStorage` (`config:call_integrations`,
  `config:call_enabled_integrations`, `callInfo`,
  `callHistoryId`, `callWidgetPosition`) plus the in-memory `sipStateAtom`,
  `rtcSessionAtom`, `currentCallConversationIdAtom`, `inCallViewAtom` and
  `callDurationAtom`, and reopens the call config picker, which unmounts
  `SipProvider` and stops the SIP user agent.
- The incoming-call popup reads `Incoming call to <integration name>`, naming
  the inbox integration `callAddCustomer` matched for the call's queue, not the
  integration's channel.
- A ringing call that another operator answers is not a missed call for the
  operators who only rang. `SipProvider` skips the `missed-call` toast when the
  PBX cancels the ring with a `Reason` header saying the call was completed
  elsewhere (`isCallCompletedElsewhere`), and the widget's call history lists
  only what `callHistories` returns, which leaves those calls out.
- Each call integration row's switch is independent: any number can be on at
  once and turning one on never turns another off. `Call from` in the dialpad
  lists exactly the integrations switched on, labelled by integration name
  (the formatted phone only when the name is empty), and
  picking one makes it `callConfigAtom`. Turning off the selected integration
  moves `Call from` to another switched-on one, or disconnects when none is left.
- Every channel-owned resource row carries a **Move to channel** action:
  integrations, ticket pipelines, forms, surveys and response templates, in the
  `⋮` menu of their list inside `frontline/settings/channels/:id/…` (and on the
  global `/frontline/forms` page). It opens one shared `MoveToChannelDialog`
  showing the current channel, a destination picker that excludes the current
  channel, a confirmation line once a destination is picked, and
  `Cancel` / `Move`. The dialog is always rendered as a sibling of the menu
  content, never inside it, so closing the menu does not unmount it. Forms and
  surveys also move in bulk from their command bar; that button stays disabled
  when the selection spans more than one channel, because one move carries one
  source channel. A successful move toasts, refetches the resource's list
  queries and the channel counters, and clears the selection.
- Surveys are split across two routes, mirroring how forms are laid out.
  `frontline/settings/channels/:id/surveys` manages the channel's surveys: the
  settings breadcrumb resolves to `Channels / <channel> / Surveys` and carries the
  `Create survey` button on the right, the sub-header holds only the status/search
  filters and the record count, and the page renders a `RecordTable` list, the
  per-row results dialog, and a command bar that archives or removes a
  selection. It is the `Surveys` section of the channel workspace.
- A survey requested by a client portal user arrives as `pending` and is
  approved from this list. The status filter offers `pending` alongside
  `active` and `archived`, `FormStatus.Badge` renders `pending` as a warning
  clock badge, a `Created by` column names the requester next to a
  `Client portal` badge (falling back to the team member's full name for an
  agent-created survey), and the channel sub-header carries a
  `<n> pending approval` shortcut that filters the list — it reads its own
  `surveyTotalCount` with `status: 'pending'`, so it stays visible under any
  other filter, and is skipped without a `channelId` so the
  `frontline/surveys` page never shows that shortcut. A
  pending row's row menu swaps Archive/Unarchive for `Approve` and `Reject`,
  and the command bar shows an `Approve` button whenever the selection holds a
  pending or rejected survey and a `Reject` button whenever it holds a pending
  one, acting only on those ids. Approving is a `surveyToggleStatus` to
  `active`; rejecting opens `SurveyRejectDialog`, which requires a typed reason
  (capped at `MAX_REJECTION_REASON_LENGTH`, with a live counter) before it
  sends `surveyToggleStatus` to `rejected` with that `reason`. Both refetch the
  list and the counts.
- A rejected request keeps the requester's work instead of deleting it. The
  status filter offers `rejected`, `FormStatus.Badge` renders it as a
  destructive circle-x badge, and a rejected row's menu still offers `Approve`
  (never `Reject`, which the API accepts only from `pending`) so an agent can
  reverse the call, plus `Delete` to clear it. The reason lives on
  `Survey.rejectionReason`; the status cell wraps the badge in a tooltip
  carrying it, and the server drops the field on any later status change, so a
  badge without a tooltip means there is no standing rejection. `Archive`/`Unarchive` stays
  reserved for surveys that have been live.
- Creating and editing a survey is a full-page step wizard on
  `frontline/settings/channels/:id/surveys/create`,
  `frontline/settings/channels/:id/surveys/:surveyId` and
  `frontline/surveys/create`, laid out exactly like the
  form builder: a left panel carrying `IntegrationSteps` (STEP badge, progress
  bar, description) over the current step's fields, a live preview on the right,
  and a `Cancel` / `Previous step` / `Next step` footer whose last step reads
  `Create survey` or `Update survey`. The three steps are **General** (title,
  brand, and a required channel select only on `frontline/surveys/create`),
  **Content** (the survey's steps) and **Confirmation** (duration plus a
  read-only review of every step). Cancelling or finishing returns to the page
  the wizard was opened from: the channel's surveys page or `frontline/surveys`.
- The Content step is where a survey gains questions. Each survey step is an
  `InfoCard.Content` card holding its name, question, attachments, description,
  2–10 unique options and its own multi-answer switch; `Add Step` appends
  another (up to ten), the grip handle reorders them with `@dnd-kit`, and the
  trash button removes one. The name, description, grip and trash appear only once a survey
  has more than one step, so a single-question survey looks unchanged.
- Directly under the question, an `Attachments.Root` / `Uploader` / `Files` /
  `Preview` block from `erxes-ui` uploads files for that question, bound to the
  step's `attachments` field. The uploader hands back a `__typename`-free list,
  the step's Zod schema caps it at `MAX_SURVEY_ATTACHMENTS` (5, matching the
  API), and `surveySetupValuesAtom` maps each file down to `url`, `name`,
  `type` and `size` before it reaches `surveyAdd` / `surveyEdit`, so no Apollo
  metadata leaks into the mutation input.
- Every option row carries a ticket-automation popover
  (`SurveyOptionTicketConfig`): a switch, a vote threshold, and the pipeline and
  status a triggered ticket lands in. The ticket's name is derived by the API
  from the survey title and the option text — there is no field for it. The trigger
  button badges the threshold once armed and turns green once the API reports
  the ticket was already created; that state is read-only in the UI.
- The preview panel renders the wizard's live state through the real
  `MessageSurvey` component, so it shows exactly what a respondent will see, with
  Desktop/Tablet/Mobile width toggles. `MessageSurvey` renders a step's
  attachments under its question — an `image/*` file inline, anything else as a
  paperclip link — so the inbox message and the wizard preview stay identical.
  `frontline/surveys` renders inside the `SurveyView` layout: `SurveyPageHeader`
  (the `Surveys` breadcrumb, its favorite toggle and a `Create survey` button on
  the right), the status/search filters and a card board of aggregated
  `Survey.results` per survey; its empty state links only to the survey
  settings. The header button opens the wizard on `frontline/surveys/create`,
  where the header breadcrumb reads `Surveys / Create survey`. Its sidebar
  carries the same `Channels` group as `frontline/forms` (`ChooseChannel` in
  `FrontlineSubGroups`), which toggles the `channelId` query param; the
  sub-header filter also offers `By Channel` (`SelectChannel.FilterItem`,
  `FilterView` and `FilterBar`, only without a `channelId` prop) on the same
  param. The board and `SurveySubHeader`'s record count filter by it, while the pending-approval
  shortcut still only follows a channel settings page's own channel. A `View`
  control (`SurveysViewControl`, only where `SurveySubHeader` has no
  `channelId` prop) switches between the card board and the `SurveyPageList`
  record table, with its row actions and command bar; the choice persists in
  `surveyViewAtom` (`localStorage` key `surveyView`, default `grid`). Each
  board card is a link to the survey's edit wizard under its channel settings
  (`frontline/settings/channels/:channelId/surveys/:surveyId`).
- Deleting surveys always asks first, like forms: the row menu's red `Delete`
  confirms with `confirm-delete-survey-title` and the command bar's `Delete`
  with `confirm-delete-surveys` (pluralised) through `useConfirm` before
  `surveyRemove` runs.
- In a messenger conversation the composer's survey button opens
  `SendSurveyDialog`, scoped to the conversation integration's `channelId`, which
  posts a saved survey through `surveySendToConversation`.
  `MessageSurvey` then renders the tallies read-only, refreshed by the message
  subscription.
- An expanded team channel lists a `Surveys` row **above** its integration types
  when the channel has open survey conversations; selecting it filters the inbox
  with `withSurvey=true` scoped to that channel. The row and the integration-type
  rows are disjoint — the API keeps survey conversations out of an
  `integrationType`-scoped list.

- Ticket detail actions — Archive/Unarchive, Subscribe/Unsubscribe and Delete —
  live in one `Actions` menu (`ticket-detail/TicketDetailActions.tsx`) in the
  ticket record panel's actions view and in the `TicketDetailPage` header; the
  fields row carries no actions. The
  notification ticket view's `Open ticket` button opens the same record panel.
  `TicketPanelDetail` shows the ticket's one customer and one company through
  ui-modules `ContactsRelationField`: each chip opens the contact with stacked
  navigation, and the picker sets or clears `customerId` / `companyId` through
  `updateTicket` (evicting cached `getTickets` lists). Without edit permission
  the field is read-only.
  While one action is in flight the menu and its items stay disabled.
- Ticket detail chips render as labelled field groups, as Sales' deal detail
  chips do: a muted label segment, then the value and a chevron, e.g.
  `Priority | High ⌄`. A ticket select's root and `FormItem` take `label`,
  and `SelectTriggerTicket` and `SelectDateTicket` draw the chip (erxes-ui
  `Combobox.ChipTrigger`, shared with Sales) only for the `detail` and `form`
  variants with a label — every other variant and unlabelled caller keeps its
  plain trigger. Every ticket detail chip, status included, and every add
  ticket form chip is labelled; other `FormItem` callers stay unlabelled.
  Branch and department show `None` rather than repeating their label.
- Ticket start/target dates follow Sales' `DateSelectDeal`: every variant's
  popover holds erxes-ui `DatePicker` in `inline` mode (typed input above the
  calendar). The detail chip swaps its chevron for an X that clears the date
  while one is set and the field is editable. Unlike Sales, a past target
  date gets no red styling or `Ended` badge. The picked date shows at once;
  a failed save shows an error toast and, only when it is the latest save,
  rolls back to the last server-confirmed value (the `value` prop, which the
  mutation's cache write keeps current) — an older failed save never undoes
  a newer edit. Clearing sends `null`. Every variant, the add-ticket
  `FormItem` included, closes its popover on any date change and on Enter
  in the typed input (`DateSelectContent` catches Enter in the capture phase,
  since `DatePicker` stops its propagation).
- The ticket channel, pipeline and status selects create inline without leaving
  the page. `useSelectCreate` (`ticket-selects/SelectCreate.tsx`) holds the
  search and the pending name; a `Create new …: "<search>"` item appears
  whenever the search matches no name exactly, and swaps the popover to
  a small form that reuses `ChannelForm` / `CreatePipelineForm` (status reuses
  the settings status sheet's `StatusNameColorField`, which takes the
  caller's `form`, and adds a type field) and selects the new record once its list
  has refetched. Create is on only where `allowCreate` is passed: every
  `FormItem` variant (add ticket, help center panel,
  pipeline config, automation create-ticket action) and the status select's
  root (ticket detail, card, table). Pipeline needs a channel, status a
  pipeline, and the status option also `ticketStatusesManage`. No create
  option shows while the select's list query is loading or has failed.
  `SelectStatusTicket.Content` takes both `allowCreate` and the report filter's
  `onClear` ("All Statuses"); filters pass `onClear` only, never `allowCreate`.
- Runs as a Module Federation remote on port `3004`, bundled with Rspack.
- The messenger ticket form builder lives on a pipeline's configuration sheet
  (`src/modules/pipelines/components/configs/`): a pipeline owns **one**
  configuration, which picks a status and a tag group, toggles the four built-in
  ticket fields, and also selects ticket custom properties out of the
  `frontline:ticket` field groups. The four built-in fields are
  drag-reorderable and each carries its own label and placeholder. Ticket
  properties are an `Accordion` with two drag levels: the field groups reorder
  among themselves, and inside an open group its selected properties reorder
  among themselves. Switching a property on reveals its label, placeholder, and
  required inputs inline under that row and moves it into the group's selected
  block; switching it off removes it. There is no second editor section — the
  saved order is the order the list shows.
- A messenger integration attaches **several** ticket configs. The erxes
  messenger config form binds `ticketConfigIds` to `SelectTicketConfig.FormItem`,
  a multi-select over the selected channel's `ticketConfigs`.
- The erxes messenger setup wizard's Settings step (`EMSettings.tsx`) carries
  an **In-app view** switch bound to `isSupportInAppView` in
  `EM_SETTINGS_SCHEMA`. `EMStateValues.ts` emits it on
  `messengerData.isSupportInAppView` through `integrationsSaveMessengerConfigs`
  and `EMSetupSetAtom.ts` reads it back for the edit flow; the API input field
  must exist for the save to succeed. There is no "notify customer" switch:
  messenger replies are never emailed, so `notifyCustomer` was removed from
  the UI and the `IntegrationMessengerData` input.
- The messenger save mutations (`SAVE_EM_CONFIGS_MUTATION`,
  `SAVE_EM_APPEARANCE_MUTATION`) send only `_id`, `brandId` and their payload.
  The channel goes through `integrationsCreateMessengerIntegration` /
  `integrationsEditMessengerIntegration`, which `useCreateMessenger` and
  `useEditMessenger` run first.
- The erxes messenger Appearance step (`EMAppearance.tsx`) edits `uiOptions`:
  colours, logos, hero style, navigation bar, and an `isSupportInAppView`
  switch (default off).
- Registers navigation, settings navigation, relation widgets, property inputs,
  and activity rows with the host via `CONFIG` in `src/config.tsx`.
- Conversations have no Convert menu. Tickets and deals are created from
  their own apps or from the conversation rail's Tickets / Deals tabs, and
  keep only the customer (`customerId`), never the conversation.
- Inbox navigation splits into **Me** — the integration types in use by the
  caller's personal channel, listed flat — and **Team inbox**, where every team
  channel is a collapsible row over the integration types in use inside it.
  Discord servers and Brands groups follow.
- A conversation row is a focusable `role="button"`. Enter or Space on the row
  opens it. Its checkbox and time button are separate controls: neither opens
  the row, by key or by click.
  A keyboard-focused row checkbox shows in place of the avatar.
  A keyboard-focused row shows an Enter key hint in place of its time; hover
  alone does not.
- Opening a conversation from the list pushes a history entry: Back returns to
  the list or the previous conversation, and Forward reopens it.
- `ConversationDetail` keeps `activeConversationState` on the `conversationId`
  in the URL, so Back and Forward move it too; the notification sound skips
  only the conversation on screen. Message avatars use that state's customer
  only when it is the message's own customer.
- `Team inbox` channel rows carry the caller's unread count from
  `Channel.unreadConversationCount` and dim when it is zero; integration-type
  rows in both groups carry their open-conversation count from
  `conversationCounts` and show a warning dot when some are still awaiting a
  reply. The `Me` header carries the group total as "N unread".
- Those unread badges stay live: `useChannelUnreadUpdates` subscribes to
  `conversationClientMessageInserted` for the current user and refetches
  `GetMyChannels`, debounced by a second. Marking a conversation read refetches
  the same query so the badge falls again.
- `Team inbox` lists channels in the name order `getMyChannels` returns; there
  is no sort control. Channels with nothing unread (and that are not the
  selected channel) collapse behind a single "N quiet teams" row, unless every
  channel is quiet.
- Each team channel row shows an avatar stack of its members, rendered from one
  batched `GetChannelMembers` query for the whole group.
- The conversation filter popover carries an `Automation status` sub-view over
  the `automationStatus` query param: `responded` (automation touched the
  conversation at all), `standby` (handoff requested), `handoff` (an operator
  took over). It is single-select, each row shows its count from
  `conversationCounts`, and `responded` is a superset of the other two, so the
  three counts overlap by design.
- Selecting a nested integration type filters the conversation list by both
  `channelId` and `integrationType`; selecting a channel row filters by
  `channelId` and clears `integrationType`.
- Channel creation from either the settings page or the Team inbox group; the
  form sends no `scope`, so the API creates a `team` channel.
- A `Personal channel` settings route (`/frontline/settings/personal-channel`)
  acting as the profile for the user's private inbox, laid out as the same
  channel workspace as a team channel (`PersonalChannelLayout`): the rail
  carries a `Private` badge, a single **General** section
  (`/personal-channel/general`, the index redirects there) with the inline
  name/icon/description form and no Danger zone, and the Connected/Available
  integration catalogue a team channel offers, opening at
  `/personal-channel/details/:id/:integrationType`; an `:id` other than the
  user's personal channel redirects to the same path for their own channel.
  There are no Members,
  Pipelines, Forms, Surveys or Response templates sections. Opening it is what
  provisions the channel — there is no create button anywhere for personal
  channels.
- Channel member management, integration attachment, and per-channel forms,
  pipelines, and response templates.
- Renders plugin-specific automation trigger/action forms selected by node type
  in each module's `*RemoteEntry.tsx`.
- The **Form submitted** trigger form (`widgets/automations/modules/form`)
  picks a channel, then a form from that channel, then optional field
  condition rows (field · operator · value) joined by Match all / Match any.
  Operators come from `ui-modules` `AUTOMATION_CONDITION_OPERATORS`; a field
  with options offers them as the value, and unary operators hide the value.
  Changing the channel or form clears the rows, because field ids belong to
  one form.
  The form's answers appear in the builder's Variables panel as **Form
  answers**, which `frontline_api` lists from the saved trigger config; no UI
  code here builds them.
  In execution history the run's name links to the form's submissions
  (`/frontline/forms/submissions/:formId`), the customer and the
  conversation (`FormHistoryName`).
- The Create ticket action's Priority, Assignee and placement can be made
  conditional: rows of conditions each with their own value, plus an Otherwise.
  Placement (channel, pipeline, status) is one conditional over all three keys,
  rendered by `TicketPlacementFields` for the plain value and every rule, so a
  rule never pairs a status with another pipeline. The field
  then stores a `<< cond:<id> >>` token; the rules live in the config's
  `_conditionals`, are kept by the automations host and are decided by the
  engine before `frontline_api` receives the config.
- The mail module's `Email Received` trigger form filters by inbox (a checklist
  of `mailInboxes`, which lists only inboxes in channels the user can see;
  hidden inboxes already selected by someone else stay selected), sender addresses, subject keywords and body keywords, and
  can opt in to unverified senders. `Send Email` and `Draft Email Reply` share
  one reply form: an optional subject, the message as a `PlaceholderInput`
  expression (typically an AI Agent output), and whether to resolve the
  conversation once sent.
- A mail conversation lists each AI draft under the thread, labelled with the
  sender and time of the mail it answers. Send delivers it and reports the real
  delivery outcome; Edit swaps the card for a subject field and an editable body
  validated as non-empty; Delete asks for confirmation. Drafts appear and vanish
  live through `mailDraftChanged`, and a skeleton stands in while the first
  load is in flight. Draft mutations update the Apollo cache instead of
  refetching the list (Save writes the returned subject, body and status;
  Send and Delete evict the draft), so the subscription's refetch is the only
  one.
- The Facebook message trigger reads without opening anything: each condition
  card shows what it currently listens for, and the bot picker shows each bot's
  page and health, refusing a broken one.
- The Facebook comment trigger names the other automations answering the same
  post scope on that bot, since two of them post two public replies under one
  post. A new one starts on first-level comments only; a saved one keeps
  whatever it had.
- Names, on the Facebook message trigger form, which other automations already
  listen for the same Get Started, persistent menu item, ice breaker, keyword or
  keyword-less direct message on that bot. Any claim — draft included, since a
  draft becomes active later and nobody watches for that moment — stops the
  condition from being selected, unless this automation already selected it,
  which stays editable. A condition that owns a configuration also cannot be
  turned on while that configuration is empty. Only Get Started is unopenable,
  because it is the one condition with nothing to configure.
- Configures a Facebook bot's ice breakers — the questions Messenger shows under
  “Tap to send” before the first message — and the Get Started button's label,
  both previewed and both usable as automation trigger conditions.
- Previews a Facebook bot beside its form: a Messenger frame showing the
  welcome screen (greeting plus Get Started) and the persistent menu exactly as
  `connectBotPageMessenger` composes it, on a phone or the desktop chat window,
  including the Get Started action the backend prepends (only when the bot has
  at least one menu item; with none, the preview shows no ☰ button), and flagging menu items
  that never reach Facebook. Tapping a menu action in the preview names what it
  actually does — opens a webview, hands off to a person, resumes a paused step,
  starts a listed automation, or reaches nothing. Only a plain button menu item
  can be listened for; a link, a human handoff and a back action are each
  consumed before the trigger. Typing in the preview's composer resolves the
  same way for direct messages, mirroring `checkContentConditions`. When nothing
  listens, the preview links to a new automation already carrying the trigger
  condition that would catch that exact tap or message, plus an empty Send
  Facebook Message action wired to it. A menu item or ice breaker added since
  the last save is marked unsaved and offers no link, because a trigger
  condition addresses it by an id that does not exist yet.
- Lists the automations already listening to a bot on the bot form itself,
  matched by `botId` inside a `frontline:facebook.messages` trigger config.
- Starts an automation from a saved bot: the bot sheet links to the automation
  builder with a `frontline:facebook.messages` trigger already carrying that
  `botId`, built through `buildAutomationSeedLink` from `ui-modules`.
- Starts an AI reply flow from a saved bot: "AI messenger reply" / "AI comment
  reply" in the same menu open `FacebookBotAiReplyDialog`, which picks an agent
  (`FacebookBotAiAgents` → core `automationsAiAgents`; "Create AI agent" goes
  to `/settings/automations/agents/create` in the same tab with a `returnTo`
  link back to the current URL, whose `botId` and `aiReply` query reopen the
  sheet and this dialog) and seeds trigger → `aiAgent` (`generateText`, input
  `{{ trigger.content }}`) → Facebook message/comment reply whose text is
  `{{ actions.<agentNodeId>.text }}` (`utils/buildAiReplySeedLink.ts`). The
  messenger trigger is a direct condition with no keyword rules (any text);
  the comment trigger is `postType: 'any'`.
- The Instagram bot sheet (`instagram/components/bots/components/AutomationBotForm.tsx`)
  carries the same menu: `InstagramBotCreateAutomationButton` seeds a message
  or comment trigger with the bot, and "AI messenger reply" / "AI comment
  reply" open `InstagramBotAiReplyDialog` (`aiReply` query; the sheet itself
  reopens from `instagramBotId`). It reuses the Facebook `automationsAiAgents`
  hook and `useFacebookBotAutomations` with the Instagram trigger types;
  `useInstagramBotAiReplyClaims` blocks on an active automation that already
  answers any text or any post. `utils/buildAiReplySeedLink.ts` seeds trigger
  → `aiAgent` → `frontline:instagram.messages.create` (text
  `{{ actions.<agentNodeId>.text }}`) or `frontline:instagram.comments.create`
  (`text`, the single field its form writes). The Instagram message trigger
  schema accepts a direct condition without keyword rules for this reason.
- Attaches a Facebook Messenger bot to an integration from the integration list
  itself: a `Bot` column on the facebook-messenger table and a bot section in the
  integration edit dialog, both showing the bot's name and health, and both
  opening the bot form with that integration's account and page already bound.
  The bots settings sheet shows that same form for a saved bot, and keeps the
  account/page steps only for creating one.
- The Facebook comment reply action holds a set of reply variants and one is
  picked at random per comment; a single variant is warned about, because Meta's
  Spam policy restricts pages "posting repetitive content" regardless of rate.
  Public replies are paced through an outbox so a page sends at most a set
  number a minute, and paused on the bot for hours after Facebook refuses one;
  a paused reply waits the window out and is only dropped once it is a day old.
  History reports the queue, the wait, the expiry and which variant went out. Private replies are never paced. The bot form reports its
  Public replies are also capped per post, paced through an outbox so a page
  sends at most a set number a minute, and paused on the bot for hours after
  Facebook refuses one. History reports the queue, the skip, the pause and which
  variant went out. Private replies are never paced. The bot form reports its
  own health: the breaker's pause, the last error, and how many replies are
  queued, sent and failed for that page.
- Facebook bot message action supports a drag-orderable message sequence of
  text, card, quick replies, input, image, attachments, audio, and video, with
  postback/link buttons and optional connects.
- Caps the Facebook message sequence at one message under a comment trigger only
  until the customer clicks a button: an action reached through an optional
  connect gets the full five, one reached through `nextActionId` stays at one.
  The sequence header explains the cap whenever it applies.
- Composes Facebook page posts from the integrations sidebar: channel and page
  selection, message, optional link, drag-and-drop image upload (max 10), and a
  permalink to the published post.
- The Facebook and Instagram connect dialogs show a `Reconnect` badge, with
  the Graph error in its tooltip, on an account whose pages cannot be read,
  instead of a page count. The Instagram dialog shows this only on the selected
  account row.
- The page step of the Facebook connect dialog names, at the end of each page
  row in use, its channel and integration; the trigger opens a popover with
  the channel, integration, bot (with health) and the automations listening to
  that bot (`FacebookPageUsage`), and a `Manage integration` link to the
  holder's channel integrations page. These links open in a new tab so the
  wizard keeps its progress. Used pages stay enabled `Command.Item`s (so search
  filters them and the trigger is clickable) and refuse selection in
  `onSelect`. The Instagram page step names
  the channel and integration of a page in use.
- Account lists inside a sheet (`InstagramGetAccounts`,
  `InstagramBotPageAccountsStep`) must not keep the `erxes-ui` `Command.List`
  default `max-h-72` with its hidden scrollbar: the sheet content is a
  `flex flex-col overflow-hidden` column and the list gets
  `max-h-none overflow-y-auto` inside a `flex-1` radio group, so every account
  stays reachable however many are connected.
- `InstagramPageInfo` and `FacebookPageInfo` call their `use*BotPages` hook
  before any early return; the hook passes `skip: !accountId` to `useQuery`
  instead of the component skipping the hook. A hook after the "select a page"
  return changes the hook count when the page is picked and crashes the bot
  sheet with React error #310.
- A channel opens as one workspace: a left rail
  (`channel-workspace/ChannelWorkspaceNav`) beside the active section, both
  under the pathless layout route `ChannelWorkspaceLayout`. The rail shows the
  channel's icon, name and description, a `Channel`
  group of sections from `CHANNEL_SECTIONS` — General, Members, Pipelines,
  Forms, Surveys, Response templates, each list section with its count from
  `useChannelSectionCounts` — and the integration catalogue split into
  `Connected` (kinds with at least one integration in the channel, with a count
  and a red dot when any of them is unhealthy) and `Available`, plus an
  `N of M connected` footer. Sections and integrations are links to the
  existing routes (`/:id/general`, `/:id/members`, `/:id/pipelines`, `/:id/forms`,
  `/:id/surveys`, `/:id/response`, `details/:id/:integrationType`), rendered
  inside the layout's `Outlet`, so the rail never unmounts, deep links and
  browser history keep working, and section chunks load under the layout's own
  `Suspense`. `/:id` renders Members and marks it active. Full-page flows —
  form and survey create/detail, form submissions, response detail and the
  pipeline redirect — stay outside the layout. The rail's integration data is
  `ChannelIntegrationsPeek` grouped by `groupIntegrationKinds`. The peek reads
  `CHANNEL_INTEGRATIONS_PEEK_LIMIT` (100, the API's page maximum) through its
  `$limit` variable; when the channel holds more, the rail footer says the
  counts cover only the first page instead of showing them as complete. Do not
  switch the rail to `integrationsTotalCount.byKind`: it skips the private
  integration visibility filter the `integrations` list applies. The catalogue
  is `useIntegrationEntries` (Call Pro only when enabled), shared with
  `IntegrationList`. Member counts come from `GetChannelMembers` (active
  members only, `isActiveChannelMember`), so adding or removing a member
  updates the rail.
- Channel editing lives in the workspace's **General** section
  (`/:id/general`, `ChannelGeneralSection`); the channel list's `Edit` action
  navigates there instead of opening a panel. It renders `UpdateChannelForm`
  inline: name with its icon picker on one row, an optional description, and
  a footer with `Discard` / `Save changes` enabled only while the form is
  dirty. Users who are neither the workspace owner nor a channel admin
  (`useCanManageChannels`) see the fields disabled with a lock notice and no
  Danger zone. The Danger zone deletes the channel through `useChannelDelete`
  (typed `delete` confirmation, error toast, then back to the channel list).
  The `frontline:channel` record panel still edits an existing channel with
  the same fields for direct `?panel=` links.
- The inline General form's Discard resets the form to the saved values,
  which also removes its draft (`usePanelFormDraft`'s watcher deletes a draft
  that matches the defaults), so a discarded edit never returns on remount;
  `shared/hooks/__tests__/usePanelFormDraft.spec.tsx` covers this.
- Every string the channel workspace, General section, channel forms and
  Integrations config render has a key in both
  `backend/gateway/src/locales/{en,mn}/frontline.json` (`modules.channels.*`,
  and `modules.integrations.*` for `config-*` and `providers`). Add new copy to
  both files with the same placeholders; the inline `t(key, default)` fallback
  is English only.
- `ChannelForm` is the one set of channel fields, shared by the create panel,
  `UpdateChannelForm` (`withMembers={false}`) and the ticket channel select's
  inline create. Create shows a one-line intro, autofocuses the name, offers
  `Add teammates` with the hint that the creator joins as channel admin (the
  API adds the creator as admin and drops them from `memberIds`), and submits
  as `Create channel`. `CHANNEL_SCHEMA` requires a non-blank, trimmed name.
  `IconPicker` keeps internal state, so `ChannelForm` keys it by the field
  value to show resets and discards.
- The channel list's integrations cell opens a popover
  (`ChannelIntegrationsPeek`, query `ChannelIntegrationsPeek`) listing every
  integration of that channel with kind, Facebook page names and health —
  broken first, archived last — plus a Repair button on broken rows and the
  full row action menu, without leaving the list.
- The erxes Messenger setup keeps its six steps; their labelled progress
  segments jump to any step (`IntegrationSteps` `onStepClick`), and an edit can
  be saved from every step (`useEMEditSave`). The Config step puts name and
  brand on top and Bot / Ticket / Knowledge base in tabs: Bot lists the
  automations whose `frontline:inbox.messages` trigger names this integration
  and opens a seeded builder in a new tab; Ticket and Knowledge base create a
  ticket config or topic in place when none exists, then select it.
- The messenger setup preview walks the widget's ticket flow over the picked
  configs (`EMPreviewTicketFlow`): start, choose a config when there are
  several, then its form with the config's labels, placeholders and required
  marks. Submit stays disabled; the preview sends nothing.
- Facebook pages show as `FacebookPageLink` (avatar from the public Graph
  picture URL, name, opens `facebook.com/<pageId>` in a new tab): the `Page`
  first column of the Facebook messenger/post integration tables, the channel peek,
  and the bot preview's Messenger header (`MessengerFrame` `pageUrl`). Page
  names come from the integration's `facebookPage` (page token, not the shared
  app quota); a page whose token is dead shows no name.
- The inbox composer is note-only (Reply tab disabled, Internal Note selected)
  for `lead`, `calls`, `callpro` and `mail` conversations — the first three
  cannot carry an outbound reply, and mail replies go through the mail compose
  box. The list lives in `NOTE_ONLY_INTEGRATION_KINDS` in
  `conversation-detail/constants/composer.ts`.
- The ticket list/board filter offers Branch and Department multi-selects
  (`SelectBranches` / `SelectDepartments` from `ui-modules`) bound to the
  `branchIds` / `departmentIds` query params, which `useTicketsVariables` sends
  as `ITicketFilter.branchIds` / `departmentIds`.
- The ticket list and board offer Company and Customer single-select filters.
  `useTicketsVariables` sends their URL values as `companyId` and `customerId`.
  When both are set, a ticket must match both contacts, including live updates.
- Ticket detail and the ticket table edit the single `branchId` /
  `departmentId` through `SelectBranchTicket` / `SelectDepartmentTicket` with
  an `id`; detail gates them by `canEditTicket` like its other fields.
- The same filter carries the shared `PropertiesFilter` from `ui-modules`
  scoped to `frontline:ticket`; its `propertiesData` query param is sent
  unchanged as `ITicketFilter.propertiesData`.
- Ticket tag selection (board card, detail sheet, create form) shows a single
  count trigger — a tag icon plus placeholder, or "Tag +N" once tags are
  selected — instead of listing every selected tag inline; the board card also
  renders up to 5 tag pills with a "+N" overflow badge below the card body.
- The ticket index favorite breadcrumb waits only while selected channel or
  pipeline metadata is loading. A terminally missing selection falls back to
  the tickets-only breadcrumb, while query failures render an explicit error
  state.
- Every report card names its icon-only controls after the card: the drag
  handle, the chart-type trigger, and the Previous and Next page buttons, for
  example "Next page of Conversation Open". `SelectChartType` and
  `ChartPagination` read the title from the enclosing `FrontlineCard` through
  `useFrontlineCardTitle`, so callers pass nothing.
- The ticket reports board renders the default charts from
  `TICKET_DEFAULT_CARD_CONFIGS` plus every saved chart returned by
  `reportCharts`. **Every** ticket card — status summary, date, source, tags,
  custom properties, and list — carries Save in its header: it names the current
  filter selection into a new saved chart, which appears on the board
  immediately and reopens with those filters restored. The default charts are a
  frontend constant and are never modified by saving; a saved card additionally
  carries a delete action.
- The ticket note composer (`NoteInput`) opens with the inbox's own **Reply |
  Internal Note** segment tabs (`ComposerModeTabs`) and starts on Internal Note.
  A hint line under the tabs says who will read the message: internal notes are
  "Only visible to your team"; a reply names the customer address and the
  pipeline address it will be emailed from (`mailTicketReplyTarget`), warns when
  the ticket has no customer email, and otherwise says the customer sees it in
  the client portal. Internal mode tints the composer and its **Add note**
  button with the warning colour; reply mode sends with **Send**. Each note in
  the ticket timeline carries a badge from `getNoteKind`: Internal Note (warning
  tint), Received by email, Sent from the client portal, Emailed to
  `<recipient>`, or Visible to the customer. A mailed note shows its delivery
  state beside that badge — Sending…, Not delivered with the transport error,
  or Bounced with the rejected recipients — and a failed or bounced card gets
  a destructive border; the composer also raises a destructive toast when the
  reply it just saved was not delivered. When `mailDelivery.canRetry` is true —
  a failed send, or one stuck sending for over ten minutes — the card offers
  **Try again** (`useRetryTicketNoteMail` → `mailTicketNoteRetry`) with a hint
  chosen from `retryable`; the mutation returns the note, so the card updates
  from the Apollo cache. Bounced mail gets no retry, since the same address
  would bounce again. A note with no text renders no text block, and the
  composer sends an attachment-only note with empty `content` (never `"[]"`,
  which the read-only editor printed literally); `hasNoteText` also hides the
  `"[]"` of notes saved before. An inbound attachment the server could not
  store is listed under the note from `unsavedAttachments` as a warning row:
  it opens the mail worker's temporary link while `expiresAt` is in the future
  ("Not saved · the link works for N more days") and otherwise shows the
  translated `attachment-unavailable` text without a link. A note that came in
  by email (`getNoteKind` → `emailReceived`) renders through the inbox's
  sandboxed `EmailBody` iframe instead of `BlockEditorReadOnly`, so mail CSS
  stays inside the frame, remote images and tracking pixels wait for "Show
  images", links open in a new tab, and storage-key images resolve through
  `readImage`; `storageImageSources` marks those keys, plus the note's
  attachments, as trusted so a signature logo is not blocked.
- The Ticket List report card's trailing settings icon is the
  `RecordTable.ColumnSelector`: it toggles, reorders and pins columns for
  name, number, created, status, state, priority, assigned, created by,
  channel, pipeline, tags, branch, department, start date, due date, and one
  read-only column per `frontline:ticket` property field. The choice persists
  per browser under the `frontline_ticket_report_record_table` table id.
- The Ticket List card's Excel download exports exactly the columns currently
  visible in its table, in their on-screen order and with the same headers,
  including property columns. It is disabled until the table has rendered.
- GraphQL codegen (`client-preset`) validates every GraphQL document against
  the composed gateway schema and generates result and variable types
  into `src/gql/`.
- Mail documents, including provider setup and pipeline mail settings, use
  `gql()` from `~/gql`. Thread, draft, sender, connection, zone, quota and
  readiness response types derive from generated operation selections.
- The report module is typed from the schema: its documents, and the call
  report documents it reads from `integrations/call/graphql/queries/`
  (`callStatistics.ts`, `callHistoryList.ts`), are `gql()` documents, and its
  hooks and response types come from the generated query types.

## Architecture

Telegram setup and provider-specific presentation live in
`src/modules/integrations/telegram/`. It reuses `ComposerShell`, `ComposerEditor`,
`ComposerToolbar`, `useComposerSend`, `messageReplyState` and `MessageAttachments`.
Composer components live in `conversation-detail/components/composer/` and
their hooks in `conversation-detail/hooks/composer/`. `MessageInput` composes
the shared draft, attachment, gallery and send hooks; Telegram keeps its
provider flags at those existing entry points.
`TelegramMessageAttachments.tsx` only adds the Cloudflare Stream player and
media open links; native audio/video/image/file rendering remains shared within
Frontline. No separate Telegram editor or reply atom is needed.
`TelegramConfig.tsx` provides the Integrations config pane and links to the
existing personal/team inbox routes, where `TelegramIntegrationDetail.tsx`
owns the setup form and connection actions.

| Area                      | Path                                                                                                                                              | Responsibility                                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App sidebar               | `frontend/plugins/frontline_ui/src/Sidebar.tsx`                                                                                                   | `FrontlineSidebar` (app sidebar) and `FrontlineSidebarFooter` (Settings link), rendered by the `./frontline` entry through `AppLayout`                                       |
| Host registration         | `src/config.tsx`                                                                                                                                  | `CONFIG` — navigation, settings, widgets, property inputs, routes, and Module Federation exposes                                                                             |
| Federation                | `module-federation.config.ts`                                                                                                                     | Remote name `frontline_ui` and its exposes                                                                                                                                   |
| Dashboard widgets         | `src/widgets/dashboard/`                                                                                                                          | `./dashboardWidget` remote: tile definitions, config schema, report chart tile and its filter form                                                                           |
| GraphQL codegen           | `codegen.ts`                                                                                                                                      | Generates `src/gql/` (gitignored) from the composed gateway schema                                                                                                           |
| Routes                    | `src/modules/FrontlineMain.tsx`, `src/pages/`                                                                                                     | Routed pages for inbox, ticket, forms, call, channels                                                                                                                        |
| Navigation groups         | `src/modules/FrontlineSubGroups.tsx`                                                                                                              | Route-aware sidebar sub-groups for every frontline page                                                                                                                      |
| Report navigation         | `src/modules/report/constants/reportSections.ts`                                                                                                  | Report board paths, labels, icons and path matching shared by `ReportIndexPage`, which renders the boards as header tabs                                                     |
| Settings routes           | `src/modules/FrontlineSettings.tsx`                                                                                                               | Top-level frontline settings routes and their page chrome                                                                                                                    |
| Channel picker            | `src/modules/inbox/channel/components/ChooseChannel.tsx`                                                                                          | Scope-filtered channel list bound to the `channelId` query param                                                                                                             |
| Move to channel           | `src/modules/channels/components/move-resources/{MoveToChannelDialog,MoveToChannelCommandBarButton}.tsx`                                          | The shared move dialog and its command-bar trigger, used by every channel-owned resource list                                                                                |
| Move to channel mutation  | `src/modules/channels/hooks/useChannelMoveResources.tsx`                                                                                          | `channelMoveResources` plus the per-resource list of queries a move refetches                                                                                                |
| Inbox nav trees           | `src/modules/inbox/channel/components/{PersonalInboxNav,TeamChannelsNav}.tsx`                                                                     | The `Me` group and the `Team inbox` group, each rendering its own `NavigationMenuGroup` header                                                                               |
| Channel nav row           | `src/modules/inbox/channel/components/ChannelNavItem.tsx`                                                                                         | The shared selectable, collapsible channel row both inbox nav groups render                                                                                                  |
| Nav group actions         | `src/modules/NavigationGroupActions.tsx`                                                                                                          | Click guard for a `NavigationMenuGroup` `actions` slot                                                                                                                       |
| Sidebar counts            | `src/modules/inbox/conversations/hooks/useConversationCounts.tsx`                                                                                 | Filter counts, plus the awaiting-reply figure per integration type inside one channel                                                                                        |
| Live unread               | `src/modules/inbox/channel/hooks/useChannelUnreadUpdates.tsx`                                                                                     | Subscribes to incoming customer messages and refreshes channel unread counts                                                                                                 |
| Channel settings          | `src/modules/channels`                                                                                                                            | Channel CRUD, members, GraphQL documents, form schemas                                                                                                                       |
| Integrations config       | `src/modules/integrations-config/`, `src/pages/IntegrationConfigPage.tsx`                                                                         | Config route tree, providers rail and catalogue, per-provider pane                                                                                                           |
| Personal channel          | `src/modules/channels/components/settings/channel-workspace/PersonalChannelLayout.tsx`, `src/pages/PersonalChannelPage.tsx`                       | Personal channel workspace: route tree (General, integrations) and its rail                                                                                                  |
| Inbox                     | `src/modules/inbox/`                                                                                                                              | Conversations, messages, filters, channels, brands, integrations                                                                                                             |
| Integrations              | `src/modules/integrations/`                                                                                                                       | Provider catalog, add/edit record panels, setup, recovery and connection actions                                                                                             |
| Call Pro                  | `src/modules/integrations/callpro/`                                                                                                               | Record panels over shared `CallProIntegrationForm`, webhook URL hint, recording player, and the caller-to-customer picker                                                    |
| Ticket                    | `src/modules/ticket/`, `src/modules/pipelines/`, `src/modules/status/`                                                                            | Ticket boards, pipelines, statuses                                                                                                                                           |
| Ticket notes              | `src/modules/activity/components/{NoteInput,NoteInputToolbar,NoteAudienceHint,NoteInputReadOnly}.tsx`, `src/modules/activity/utils/noteKind.ts`   | Ticket composer with reply/internal tabs and audience hint, and the timeline note card with its kind badge                                                                   |
| Composer mode tabs        | `src/modules/inbox/conversations/conversation-detail/components/ComposerModeTabs.tsx`                                                             | The Reply / Internal Note segment tabs shared by the inbox `ComposerShell` and the ticket `NoteInput`                                                                        |
| Forms                     | `src/modules/forms/`                                                                                                                              | Form builder, preview, submissions                                                                                                                                           |
| Help Center               | `src/modules/helpcenter/`, `src/pages/HelpCenterIndexPage.tsx`                                                                                    | `/frontline/helpcenter` — the help center record table (columns, more column, filter, total count, command bar) and create/edit record panels with legacy `editId` redirects |
| Surveys management        | `src/modules/survey/components/survey-page/`, `src/pages/ChannelSurveysPage.tsx`                                                                  | Channel-scoped list, results dialog, command bar, create button, detail breadcrumb                                                                                           |
| Survey wizard             | `src/modules/survey/components/{SurveyCreate,SurveyEdit}.tsx`, `src/modules/survey/components/mutate/`, `src/pages/Survey{Create,Detail}Page.tsx` | Three-step create/edit flow, `Add Step` builder, live preview                                                                                                                |
| Survey ticket automation  | `src/modules/survey/components/mutate/SurveyOptionTicketConfig.tsx`                                                                               | Per-option threshold, pipeline and status picker for automatic ticket creation                                                                                               |
| Survey wizard state       | `src/modules/survey/states/surveySetupStates.tsx`, `src/modules/survey/constants/surveySetup*.ts`, `src/modules/survey/hooks/useSurveyMutate.ts`  | Per-step Jotai atoms, wizard Zod schemas and defaults, add/edit submit                                                                                                       |
| Channel workspace         | `src/modules/channels/components/settings/channel-workspace/`, `src/modules/channels/constants/channelSections.ts`                                | Channel layout route, left rail (sections, Connected/Available integrations, summary) and the section catalogue                                                             |
| Surveys results           | `src/modules/survey/components/survey-results/`, `src/pages/SurveysIndexPage.tsx`                                                                 | Read-only aggregated results board on `frontline/surveys`                                                                                                                    |
| Surveys data              | `src/modules/survey/{graphql,hooks,types}/`                                                                                                       | Survey GraphQL documents, list/detail/mutation hooks, survey types                                                                                                           |
| Send survey               | `src/modules/inbox/conversations/conversation-detail/components/SendSurveyDialog.tsx`                                                             | Picks an active survey and posts it into the open messenger conversation                                                                                                     |
| Message copy actions      | `src/modules/inbox/conversation-messages/components/{MessageCopyActions,MessageCopyAction,CopyTextAction}.tsx`                                    | Copy text/attachment actions; Instagram images fall back to `frontlineInstagramCopyImage` via `useCopyMessageImage`                                                          |
| Form print action         | `src/modules/inbox/conversation-messages/components/{FormPrintFrame,FormPrintView}.tsx`                                                       | **Print** in a form message's `...` menu: `FormPrintView` (erxes-ui + Tailwind) is portalled into a hidden iframe that clones the host stylesheets, then the browser print dialog opens; no Documents template, no HTML strings |
| Instagram error feedback  | `src/modules/integrations/instagram/utils/`                                                                                                       | `instagramErrorFeedback` rule matcher shared by send and reaction toasts                                                                                                     |
| Cursor list adapter       | `src/modules/shared/utils/cursorList.ts`                                                                                                          | `toCursorPageInfo`, `compactList`, `mergeCursorList` for cursor lists typed from the schema                                                                                  |
| JSON narrowing            | `src/modules/shared/utils/isRecord.ts`                                                                                                            | `isRecord` type guard for `JSON` outputs that stay untyped                                                                                                                   |
| Survey inbox row          | `src/modules/survey/components/ChannelSurveyNavItem.tsx`                                                                                          | `Surveys` row inside an expanded team channel, filtering the inbox by `withSurvey`                                                                                           |
| Knowledge base routes     | `src/modules/knowledgebase/Main.tsx`, `src/pages/knowledgebase/`                                                                                  | `/frontline/knowledgebase` (redirects to the first topic, or an empty state) plus `:topicId/{articles,categories,kbsettings}`                                                |
| Knowledge base shell      | `src/modules/knowledgebase/shared/`                                                                                                               | Layout, tables, panel forms, draft state, legacy links, row actions, filters, feedback, appearance and embed components                                                      |
| Knowledge base sidebar    | `src/modules/knowledgebase/sidebar/`                                                                                                              | Topic tree, category groups, row actions, routing, prefetch and topic/category record panel entry points                                                                     |
| Knowledge base topics     | `src/modules/knowledgebase/topics/`                                                                                                               | Index redirect/empty state, topic panel form fields, list/options/mutation hooks                                                                                             |
| Knowledge base categories | `src/modules/knowledgebase/categories/`                                                                                                           | Topic-scoped category tree table, panel form, command bar and mutation hooks                                                                                                 |
| Knowledge base articles   | `src/modules/knowledgebase/articles/`                                                                                                             | Topic-scoped article table, panel form, scheduling, placement, duplication, bulk actions and hooks                                                                           |
| Knowledge base data       | `src/modules/knowledgebase/{graphql,types,constants,utils}/`                                                                                      | `frontlineKb*` operations, local KB types, icons/reactions/languages, table ids, embed builder                                                                               |
| Automation widgets        | `src/widgets/automations/modules/<module>/`                                                                                                       | Per-module trigger/action/bot/history components                                                                                                                             |
| Mail automation           | `src/widgets/automations/modules/mail/`                                                                                                           | Email Received trigger form with inbox checklist, shared Send Email / Draft Email Reply form                                                                                 |
| FB message action         | `src/widgets/automations/modules/facebook/components/action/`                                                                                     | Message sequence form, provider, constants, states                                                                                                                           |
| FB post composer          | `src/modules/integrations/facebook/components/FacebookPostSheet.tsx`, `FacebookPostImagesField.tsx`, `hooks/useFacebookPost*.tsx`                 | Post sheet, image upload state, channel/page loading                                                                                                                         |
| Call report filters       | `src/modules/report/call/components/{SubHeader,DateTimeRangeDialog}.tsx`, `src/modules/report/utils/dateFilters.ts`                               | Integration/queue/direction chips, date presets, and the date+time custom range                                                                                              |
| Call report export        | `src/modules/report/call/heatmapExcel.ts`, `src/modules/report/call/hooks/useHeatmapExport.ts`                                                    | Date × hour spreadsheet of the heatmap, built with `ExcelJS` and handed to `downloadExcel`                                                                                   |
| Call report tables        | `src/modules/report/call/components/{ReportTable,Meter}.tsx`                                                                                      | Shared density wrapper over `erxes-ui` `Table`, plus the proportional bar used inside its cells                                                                              |
| Call SLA tab              | `src/modules/report/call/components/SlaSection/`, `hooks/useSlaReport.ts`, `slaExcel.ts`                                                          | Agent and callback-window selectors, SLA KPIs, missed reasons, trend, per-queue table, breach list, Excel export                                                             |
| Reports board             | `src/modules/report/components/TicketReportsList.tsx`, `src/modules/report/types/component-registry.ts`                                           | Card layout, drag-and-drop, and the default-chart + saved-chart registry                                                                                                     |
| Saved charts              | `src/modules/report/components/report-chart/`, `src/modules/report/hooks/{useReportCharts,useTicketChartFilterConfig,useTicketChartCard}.ts`      | Save/delete actions, `reportCharts` reads and writes, capturing and restoring a filter selection                                                                             |
| Mail conversation         | `src/modules/integrations/mail/components/MailConversationDetail.tsx`                                                                             | Thread reader, compose box, delivery badges and resend, quoted-content toggle                                                                                                |
| Mail AI drafts            | `src/modules/integrations/mail/components/MailDraft{s,Card,EditForm}.tsx`, `src/modules/integrations/mail/hooks/useMailDrafts.tsx`                | Pending draft list under the thread, per-draft send/edit/delete, `mailDraftChanged` refetch                                                                                  |
| Mail body                 | `src/modules/integrations/mail/components/EmailBody.tsx`                                                                                          | Sanitised, CSP-locked `srcDoc` iframe with the remote-image gate                                                                                                             |
| Mail data                 | `src/modules/integrations/mail/{graphql,hooks}/`                                                                                                  | `mailConversationDetail` window, send and retry mutations; provider forms use scoped in-memory integration drafts                                                            |
| Mail provider setup       | `src/modules/integrations/mail/components/MailConfigUpdate.tsx`, `src/modules/integrations/mail/hooks/useMailCloudflare*.tsx`                     | Cloudflare connect form, provisioning step list, outbound state and quota, repair and disconnect                                                                             |
| Mail add wizard           | `src/modules/integrations/mail/components/MailIntegrationForm.tsx`                                                                                | Four-step record panel wizard over IntegrationSteps with scoped in-memory form and progress drafts                                                                           |
| Mail sending readiness    | `src/modules/integrations/mail/components/MailSendingRequired.tsx`, `src/modules/integrations/mail/hooks/useMailSendingReadiness.tsx`             | Names the Cloudflare domain replies leave from, or blocks the wizard's sending step with the reason and a link to Integrations config                                        |
| Mail delivery check       | `src/modules/integrations/mail/components/MailConnectionCheck.tsx`, `src/modules/integrations/mail/hooks/useMailConnectionCheck.tsx`              | Runs `mailCheckConnection` from the integration dialog and renders its verdict                                                                                               |
| Notifications             | `src/widgets/notifications/`                                                                                                                      | Notification remote entries                                                                                                                                                  |

- A filtered Forms list with no rows shows `FormsNoMatch` with Clear filters;
  first-use creation onboarding shows only when no filter is active.

## Contracts

### Provides

- Inside the erxes desktop app, `SipProvider` drives the optional
  `window.erxesDesktop` bridge (absent in a browser, where it does nothing):
  it pushes `phone({ language, status: 'connecting' | 'ready' | 'offline',
  call: { number, name, direction, talking, since, muted, held } | null,
  queues: [] })` on every phone change and `phone(null)` on unmount, and runs
  `onCommand` commands `answer`, `hangUp`, `mute`, `hold` (both toggle),
  `dial` (fills the number, opens the widget and dials when idle and
  connected or registered) and `openPhone`. `name` is always `null` and `queues` empty;
  the provider knows neither.

- `./frontline` retains its federation path and loads the named `Frontline`
  export from `src/modules/FrontlineMain.tsx`.

- `CONFIG.widgets.recordPanels` registers `frontline:ticket` with
  `detailPath: getTicketDetailPath`
  (`src/modules/ticket/constants/index.ts`), so the side panel's
  expand button opens `/frontline/tickets/:ticketId`. `TicketDetailPage`
  (`src/pages/TicketDetailPage.tsx`, lazy-loaded in `FrontlineMain`) is laid
  out like operation's task page through the public
  `RecordSidePanel expanded expandedMode="page" expandable={false}`: a
  `PageHeader` with a Tickets › ticket name breadcrumb and `TicketDetailActions`
  (`PageHeader.End` is always rendered; `RecordSidePanel`'s `minimizeTo`
  `{ frontline:ticket, /frontline/tickets }` makes it end with the shared
  minimize button, back to the tickets list with the ticket in the side
  panel), then `TicketPageFields`
  beside Description, Properties and Activity tabs, the name edited above the
  fields with `TicketPanelName`. Deleting the ticket from the page replaces it
  with `/frontline/tickets`; a missing ticket shows the panel's empty state. The
  `./recordPanel` federation expose (`src/widgets/record-panel/RecordPanel.tsx`)
  provides `frontline:ticket`
  title, actions, new, detail, properties and activity views through
  `IRecordPanelProps`. The expose uses the named `RecordPanel` export and
  supports ticket and knowledge base records; ticket properties remain available.
  `TicketPanelDetail.tsx` renders ticket fields and attachments.
- `widgets.dashboardWidgets` (from `FRONTLINE_DASHBOARD_WIDGETS` in
  `src/widgets/dashboard/frontlineDashboardWidgets.ts`) with `./dashboardWidget`
  (`src/widgets/dashboard/DashboardWidgets.tsx`, given ui-modules'
  `IDashboardWidgetProps`) provide one `configurable` tile per report registry
  key, each with a catalog `preview` kind (bar for date counts and
  per-member/per-status bars, pie for source/tag shares, table for lists and
  custom properties, line for Facebook activity); the widget `name` is the registry key, so core types it
  `frontline:<chart>`. `label` is `<chart>-title` and `description` is
  `dashboard.<chart>-description` in the `frontline` namespace. The stored
  config is `{ visualType?, filters: { date, source?, channelIds?,
pipelineIds?, pageIds? } }` (`frontlineDashboardConfig.ts`); view mode turns
  it into a `ReportChart` (`toDashboardReportChart`, id derived from the
  config) and renders the registry chart inside `DashboardWidgetCard` under
  `ReportChartEmbedProvider`, which makes `FrontlineCard` drop its frame and
  header. The chart's own loading, empty and error states show in the tile.
  supports ticket, knowledge base, Help Center, integration and settings records; ticket properties remain available.
  `TicketPanelDetail.tsx` renders ticket fields and attachments, and
  `TicketPanelName` edits the ticket's name in the panel's top bar (plain text
  without edit permission); the name is not repeated in Detail. Knowledge base
  records keep their full forms, because their titles are validated with them.
- `widgets.contactWidgets: [{ name: 'ticket' }, { name: 'conversation' }]` with
  `./contactWidget` (`src/widgets/contact/ContactWidgets.tsx`) provide contact
  overview sections. Ticket rows call `useTicketDetailSheet` with `stack: true`;
  `+` calls `useCreateTicketRecord` with customer/company defaults and stacked
  navigation. `createTicket` saves those associations; `AddTicketForm` evicts
  cached `getTickets` lists. Conversations use `useConversations({ customerId })`
  for customers and are absent for companies.

- `CONFIG.widgets.recordPanels` also registers the knowledge base saved types
  `frontline:knowledgebase.article`, `frontline:knowledgebase.category` and
  `frontline:knowledgebase.topic`, plus the draft types `frontline:article`,
  `frontline:category` and `frontline:topic`, all with `properties: false`.
  `./recordPanel` exposes the named `RecordPanel` at
  `src/widgets/record-panel/RecordPanel.tsx`; it lazy-loads
  `KnowledgeBaseRecordPanel` for those six types and ignores unsupported types.
  The views are title, actions, new, Detail and Activity, plus the article
  `media` tab (`ARTICLE_MEDIA_TAB`, label key `kb-media`). The article type sets
  `detailPath` to `getArticleDetailPath`, which keeps the topic from a
  `/frontline/knowledgebase/:topicId/articles` pathname and otherwise returns
  the topic-less article route. Activity has an explicit
  supported empty state because the available Frontline history API is
  ticket-specific. `KnowledgeBaseDetailLink` consumes legacy `editId` links.
  The actions view renders `shared/components/KbRecordActions`, which the
  article page reuses; its `onRemoved` lets a page leave a deleted record.
- `CONFIG.widgets.recordPanels` also registers `frontline:helpcenter`, with
  `properties: false` and `draftTitle: true`. `./recordPanel` exposes the named
  `RecordPanel` at `src/widgets/record-panel/RecordPanel.tsx`; it lazy-loads
  `HelpCenterRecordPanel` for that type and ignores unsupported types. The views
  are title, actions, new, Detail and Activity; the new view supplies the Create
  Help Center title.
- `FrontlineMain` lazy-loads the named `HelpCenterIndexPage` export from
  `src/pages/HelpCenterIndexPage.tsx` for `/frontline/helpcenter`.

- `CONFIG.widgets.recordPanels` also registers `frontline:integration`, with
  `properties: false`. `./recordPanel` exposes the named `RecordPanel` at
  `src/widgets/record-panel/RecordPanel.tsx`; it lazy-loads
  `IntegrationRecordPanel` for that type and ignores unsupported types. The views
  are title, actions, new, Detail and Activity. `IntegrationRecordForm` reuses
  the existing provider forms and mutation hooks.
- Settings panels register `frontline:channel`, `frontline:channel-members`,
  `frontline:pipeline`, `frontline:ticket-status`, `frontline:ticket-config`,
  `frontline:response-template` and `frontline:form-submission` through
  `widgets.recordPanels` and the named `RecordPanel` export at `./recordPanel`.
  `src/widgets/record-panel/RecordPanel.tsx` lazy-loads the settings dispatcher
  in `src/modules/settings/components/record-panels/SettingsRecordPanel.tsx`.
- Settings draft IDs encode scope with `~`: pipeline `new~channelId`, response
  `new~channelId`, ticket config `new~channelId~pipelineId`, and status
  `new~pipelineId~statusType` (an integer category from 1 through 6). Saved pipeline
  IDs optionally append their section (`pipelineId~properties`, for example).
  Loaded data takes precedence over encoded scope, draft defaults and route
  params. `SettingsPanelContext` never borrows a missing scope value from the
  host route. Pipeline and response legacy-link adapters replace the history
  entry and preserve unrelated query values, including repeated filters.

- Routes `frontline/forms` (list), `frontline/forms/create` (builder wizard),
  `frontline/forms/:formId` (builder wizard on an existing form),
  `frontline/forms/submissions/:formId` and `frontline/forms/preview`, all
  registered in `FrontlineMain`; every one but `preview` renders inside the
  `FormView` layout and its `FormPageHeader`.
- Routes `frontline/surveys` (registered in `config.tsx`, `FrontlineNavigation`,
  and `FrontlineMain`) — the survey results board — and
  `frontline/surveys/create` (`FrontlinePaths.SurveyCreate`) — the create
  wizard; both render inside the `SurveyView` layout and its `SurveyPageHeader`.
- Settings route `frontline/settings/channels/:id/surveys` (registered in the
  channels `Settings.tsx` as `FrontlinePaths.ChannelSurveys`) — the channel's
  survey management page — plus `FrontlinePaths.SurveysCreate`
  (`/:id/surveys/create`) and `FrontlinePaths.SurveyDetail` (`/:id/surveys/:surveyId`)
  for the wizard.

- Module Federation exposes declared in `module-federation.config.ts` /
  `src/config.tsx`: `./config`, `./frontline`,
  `./knowledgebase`, `./automationsWidget`, `./notificationWidget`,
  `./relationWidget`, `./contactWidget`, `./floatingWidget`, `./recordPanel`,
  `./selectErxesMessenger`.
- `CONFIG` with `name: 'frontline'`, `path: 'frontline'`, default navigation
  path `frontline/inbox`, relation widgets (`conversation`, `ticket`), the
  `ticketStatus` property input, and the `formSubmission` activity row.
- Automation remote-entry components keyed by `componentType`: `actionForm`,
  `triggerForm`, `triggerConfigContent`, `actionNodeConfiguration`,
  `automationBotsContent`, `historyName`, `historyActionResult`.
- `ChooseChannel({ scope?, emptyMessage? })` — omitting `scope` lists every
  channel the user belongs to.
- `ChooseIntegrationTypeContent({ allowedIntegrationTypes? })` from
  `src/modules/integrations/components/ChooseIntegrationType.tsx` — the sidebar
  integration-type list, filtered by type `name` when the prop is passed. A
  second, unrelated `ChooseIntegrationTypeContent` in
  `src/modules/integrations/components/IntegrationTypeFilter.tsx` backs the
  `Combobox` filter; import each from its own file.
- `IntegrationTypeItem({ _id, name, channelId?, nested?, count?, awaitingCount? })`
  — one sidebar type row. With `channelId` it toggles `channelId` +
  `integrationType` together; without it, only `integrationType`. `nested`
  indents it under a channel. `count` renders the trailing figure and dims the
  row when zero; `awaitingCount` renders the warning dot. Its icon comes from
  `INTEGRATION_ICONS` keyed by kind, falling back to `IconInbox`.
- `channelScopeOf(channel)` from `src/modules/channels/utils/channelScope.ts` —
  the single place that resolves a missing `scope` to `team`.
- `ReportComponentProps` — every report card component receives `title`,
  `colSpan`, `onColSpanChange`, plus `cardId` (the registry id for a default
  chart, the chart `_id` for a saved one) and `savedChart` when it renders a
  saved configuration. A component that ignores the last two still works; one
  that supports saving reads `cardId` for its filter atoms.
- `FACEBOOK_CHART_TYPES` and `facebookReportComponents` from
  `src/modules/report/types/component-registry.ts` — the Facebook card registry.
  `FACEBOOK_DEFAULT_CARD_CONFIGS` is the board's default catalogue, and the same
  strings are persisted as a saved chart's `chartType`.
- `useFacebookChartCard({ title, cardId, savedChart })` from
  `src/modules/report/hooks/useFacebookChartCard.ts` — the Facebook equivalent
  of `useTicketChartCard`, carrying `date` plus `pageIds`.
- `TICKET_CHART_TYPES` from
  `src/modules/report/types/component-registry.ts` — the registry keys shared by
  the default cards, `ticketReportComponents`, and each card's save action.
  These strings are persisted as a saved chart's `chartType`, so they must not
  be renamed.
- `useTicketChartCard({ title, cardId, savedChart })` from
  `src/modules/report/hooks/useTicketChartCard.ts` — the plumbing every ticket
  card shares: `id`, `filterConfig` (what gets saved), `queryFilters` (what gets
  queried, with the relative `date` resolved to a range), and `filtersRestored`.
  A new ticket card uses this rather than reading the filter atoms itself.

### Consumes

- Record panels compose the existing public `ui-modules` / `erxes-ui` controls
  and `IRecordPanelProps`. Plugin-owned `modules/shared/hooks/usePanelFormDraft.ts`
  supplies form draft restoration, dirty-state ownership and save acknowledgement;
  this is plugin-local state, not a new platform contract.

- `ui-modules` `AutomationConditionalField` for conditional action values; it
  is a drop-in for `Form.Field` taking the action form, the field names, a label
  and the same `render`. It needs the automations host's
  `AutomationConditionalsProvider`; without it the field stays plain.
- `frontline_api` GraphQL: `GetMyChannels`, `frontlineChannelList`,
  `GetChannel`, `GetPersonalChannel` (get-or-create — reading it provisions
  the channel),
  `GetChannelMembers`, `ChannelAdd` (accepts an optional `scope` variable this
  UI does not send), `ChannelUpdate`, `IntegrationsCreateExternalIntegration`,
  `IntegrationsGetUsedTypes`, `IntegrationsGetUsedTypesByChannel(channelId?,
scope?)` — the latter is already restricted server-side to channels the caller
  can see, so the UI never has to filter its result.
- `frontline_api` GraphQL subscription `conversationClientMessageInserted(userId)`
  — published to every member of the channel a customer message landed in, for
  every integration kind, so one subscription covers all of a user's channels.
- `frontline_api` GraphQL `conversationCounts(only, channelId?, brandId?,
awaitingResponse?)` — a JSON map. `only: "byChannels"` keys by channel id,
  `only: "byIntegrationTypes"` keys by integration kind, `only: "byIntegrations"`
  keys by integration id (Discord). Counts are open + new conversations; passing
  `awaitingResponse: "true"` narrows them to the ones the customer spoke last in.
- `erxes-ui`: all UI primitives — `NavigationMenuGroup`, `Sheet`, `Form`,
  `Dialog`, `Button`, `Badge`, `Label`, `Card`, `toast`, `useQueryState`,
  `useToast`, hotkey hooks.
- `ui-modules`: `useSidePanel().openRecord`, `useRelationWidget` and
  `getRelationWidgetLabel` in `ConversationSideWidget`. The conversation's
  right rail (`SideMenu`) holds a customer button, which closes any open rail
  tab and opens the conversation's customer in the app side panel
  (`core:customer`, where its linked records, Tracked data included, are
  shown); a **Tickets** tab (frontline `ticket`) and a **Deals** tab (sales
  `deals`) — the relation widgets rendered with the conversation's
  `customerId`, so they list and create that customer's tickets and deals —
  shown only when the conversation has a customer and the plugin is enabled;
  and the conversation Properties tab, which renders `FieldsInDetail` with
  `bare` (property groups only, no outer card). No other relation widgets are
  rendered beside a conversation.
- `ui-modules`: `SelectBrand`, `MembersInline`, `CustomersInline`, contacts and
  structure selects,
  `AutomationRemoteEntryWrapper`, `AutomationRemoteEntryTypes`,
  `AutomationActionFormProps` (which carries `trigger` and `targetType`),
  `splitAutomationNodeType`, `generateAutomationElementId`,
  `useAutomationRemoteFormSubmit`, `useFormValidationErrorHandler`.
- `ui-modules`: `TagsSelect` (tags-new) for the `frontline:ticket` tag type —
  `Provider`/`Value`/`Content` drive `SelectTagsTicket`; `useGetTags` reads the
  full `frontline:ticket` tag catalogue for the board card's overflow pill
  list.
- `frontline_api` GraphQL `TicketConfigs`, `TicketConfigDetail`, `TicketConfig`,
  `TicketSaveConfig` — the messenger ticket form configuration, including
  `propertyFields` (chosen ticket custom properties, each carrying the source
  property's `type` and `options` so the messenger widget can render it).
- `ui-modules` properties hooks `useFieldGroups` / `useFields` with
  `contentType: 'frontline:ticket'` — the ticket property groups and their
  fields, read straight from core; this UI never defines property metadata.
- `frontline_api` GraphQL `helpCenterConfigs(page, perPage, searchValue,
brandId)` and `helpCenterConfigsTotalCount(searchValue, brandId)`, read
  together as the help center's own `frontlineHelpCenterList` document;
  `helpCenterConfig(_id)` as `frontlineHelpCenterDetail`; and
  `helpCenterConfigUpdate(config)` / `helpCenterConfigRemove(_id)` for every
  write. The help center reads `knowledgeBaseTopics` for one thing only — the
  `Knowledge base topic` picker's options.
- `frontline_api` GraphQL `forms(channelId, status: "active", limit: 100)` as
  `frontlineHelpCenterFormOptions` — the Forms picker's options (`_id`, `name`,
  `title`), read-only, skipped until the Forms card's channel is chosen, and
  `cache-and-network` so a form created elsewhere shows up the next time the
  drawer opens. The API matches `status` literally — a form document written
  without `status` is not listed.
- `core-api` GraphQL `getClientPortals` as `frontlineHelpCenterWebsiteOptions` —
  the `Client portal` picker's options (`_id`, `name`, `domain`, `token`),
  read-only.
  The resolver ignores paging arguments and returns the newest 20 portals.
- `frontline_api` GraphQL `reportCharts`, `reportChartAdd`, and
  `reportChartRemove` — saved report charts. The board reads **all** saved
  charts in one query and filters them to the chart types it can render, and
  both mutations update that same cache entry, so a chart saved from any card
  appears without a refetch or a reload. Do not reintroduce a per-chart-type
  query: the mutation would then write to a different cache entry than the
  board reads. `ReportChartFields` selects every filter key the backend
  persists, including the Facebook card's `pageIds` and `searchValue`; a key
  left out of the fragment is saved but never restored.
- `frontline_api` GraphQL `mailConversationDetail(conversationId!, limit)` —
  returns `{ messages, hasMore }`, the newest `limit` messages oldest-first, not
  a bare list. Each message selects the fields of `MailThreadMessageData`,
  including nested addresses and attachments. `mailSendMail`,
  `mailSendReaction`, `mailMessageRetry` and `mailDraftApprove` select the
  `MailDeliveryOutcome` fields (`_id`, `deliveryStatus`, `deliveryError`,
  `bouncedRecipients`), so the caller
  reads `deliveryStatus` instead of assuming the send worked.
  New mail arrives through `conversationMessageInserted`. An
  attachment the server could not store still carries a `url` — the mail worker's
  own signed link, kept as a fallback — plus an `error` saying why it was not
  re-hosted. The chip therefore stays clickable and puts the reason in its
  tooltip; only an attachment with no link at all falls back to the dimmed state.
  `readImage` returns absolute URLs untouched, so no special handling is needed.
- `frontline_api` GraphQL `mailTicketReplyTarget(ticketId!)` — `{ from, to }`
  for a ticket whose pipeline owns a mail address, `null` otherwise. `to` is
  `null` when the ticket has no customer email. `useTicketReplyTarget` reads it
  `cache-and-network` for the composer's hint line. `ticketGetNote` and
  `ticketCreateNote` also select `mailMessageId`, which `getNoteKind` needs to
  tell a mailed note from a portal-only one, and `mailDelivery { status, error,
to, bouncedRecipients, retryable, canRetry }` for its delivery state;
  `mailTicketNoteRetry(noteId!)` resends a failed or stuck one and returns the
  note. `ticketGetNote` also selects `unsavedAttachments { name, url, type,
size, error, expiresAt }` for inbound files that never reached storage. `ticketCreateNote` errors
  when a reply cannot be mailed (no customer email, or the workspace cannot
  send); `NoteInput` shows that message in a toast and keeps the draft.
- `frontline_api` GraphQL `mailConversationDrafts(conversationId!)`,
  `mailDraftSave`, `mailDraftApprove` (returns the delivery outcome plus
  `draftId`), `mailDraftRemove`, the subscription `mailDraftChanged`, and
  `mailInboxes` for the trigger's inbox checklist.
- `frontline_api` GraphQL `mailCloudflareConnection`, `mailCloudflareZones`,
  `mailCloudflareConnect`, `mailCloudflareProvision` and `mailCloudflareDisconnect` —
  the Cloudflare section. The token is sent to fetch the domain list and again to
  connect; it is never read back, so the form always starts empty and a connected
  workspace shows the zone and worker origin instead.
- `frontline_api` GraphQL `mailCloudflareSendingQuota` — the connected account's
  sending allowance, read live from Cloudflare. It is skipped while
  `sendingEnabled` is false, so a workspace that only receives mail never pays for
  the round trip, and it is refetched with `mailCloudflareProvision` and
  `mailCloudflareConnect` so enabling sending fills the row in without a reload.
- `frontline_api` GraphQL `mailSendingReadiness` — whether this workspace can reply
  and from which domain. `cloudflare.domain` wins over `platform.domain` when both
  are ready, because a connected account addresses its inboxes on its own zone. The
  wizard gates Create on `ready` and the edit dialog reads the same query, so the
  button and the banner can never disagree with the server.
- `frontline_api` GraphQL `mailCheckConnection` — run on demand from the
  integration dialog, never cached (`fetchPolicy: 'no-cache'`), and rendered as a
  verdict rather than a toast, because its `{ ok, tenant, endpoint, error }` is
  the diagnostic itself. It is a deployment-wide check shown on an integration,
  so it is not refetched with integration data.
- `dompurify` — already a repository dependency, used to sanitise mail bodies
  before they reach the reader's iframe.
- `frontline_api` GraphQL `reportFacebookSyncPostStats` — the Sync button on
  the posts card. It is the only place this UI causes a Meta API call, it is
  always user-initiated, and it refetches `reportFacebookPosts` and
  `reportFacebookSummary` on completion so the table shows the new numbers
  without a reload.
- `frontline_api` GraphQL `reportFacebookPages`, `reportFacebookSummary`,
  `reportFacebookActivity`, `reportFacebookPosts`, and `reportFacebookBots` —
  the Facebook board's data. `reportFacebookPosts` pages on the server
  (`limit` + `page` in the filter), every other card pages client-side through
  `useChartPagination`.
- `react-i18next` with the `frontline` namespace. The ticket note surfaces use
  keys the gateway locales do not carry yet, so they render their inline
  English fallback: `write-a-message`, `add-note`, `ticket-reply-portal-only`,
  `ticket-reply-no-recipient`, `ticket-reply-emailed`, `note-email-received`,
  `note-portal-received`, `note-email-sent`, `note-customer-visible`,
  `note-email-sent-to`, `ticket-reply-not-delivered`,
  `email-delivery-stuck-hint`, `email-delivery-resent` and
  `attachment-not-saved-days`.
- The composed gateway schema from `gateway:schema:compose`, consumed only at codegen time. Runtime requests continue through the published GraphQL contracts.

## Data and State

- `usePanelFormDraft` retains form values and pending-save ownership by draft
  collection and record scope. Save acknowledgements retain only input changed
  after submission while accepting newer untouched server fields.
  Save acknowledgement and remounted-form reconciliation share the same strict
  changed-field merge; neither replaces input with an older submitted snapshot.
- Async form uploads capture unique completion tokens in their retained record
  scope. Scalar image replacement and removal invalidate older uploads for that
  field; attachment additions merge
  with the latest retained values. Discard, deletion and session cleanup invalidate
  old callbacks. Knowledge base and Help Center uploads use the public
  `useErxesUpload().uploadFile` promise and settle both successful and failed
  requests before releasing Save; oversized files are rejected before capture.

- Ticket create drafts and attachment operation locks live in plugin-owned Jotai
  state, scoped by signed-in user. They survive component remounts in this
  session; ticket drafts clear on confirmed discard or successful creation
  unless newer edits remain.
- Knowledge base panel field drafts, mounted form ownership and pending saves
  stay in plugin-owned Jotai memory scoped by signed-in user, kind and record
  or create placement.
  `useKbPanelCreatePlacement` additionally retains each history entry's accepted
  topic/category and observed public defaults source through filter navigation
  and remounts. Authentication changes clear retained drafts, saves and placements.
- Help Center form drafts use `helpcenter/states/helpCenterPanelDraftsState.ts`
  with user/record keys and the shared `usePanelFormDraft` lifecycle. They stay
  in memory and clear on confirmed discard, completed save or record removal.
  Pending saves are shared by record; new-draft generations prevent a remount
  from creating twice or reusing a completed creation as another new record.
  Every existing-record save reads the full config through `GET_HELP_CENTER`
  with `network-only`, compares it with the accepted baseline and requires
  affirmative overwrite confirmation when it changed. Failed and missing-record
  reads preserve input for retry. Completed creation retires the New generation
  and its created ID before closing. Newer input, if present, moves to the saved
  record's draft and opens that record in the still-active panel. Another Create
  never uses the previous site's ID.
- Channel create/edit, response template, ticket configuration, pipeline
  create/General/Mail, ticket status and channel member editors persist unsaved
  values and their original defaults in plugin draft atoms through
  `src/modules/shared/hooks/usePanelFormDraft.ts`. Draft keys identify saved
  records or scope new records to their channel and, for ticket configurations,
  pipeline. Status drafts identify their saved status or pipeline/type, and
  member drafts identify their channel. Cancel clears the stored draft.
  Edit acknowledgements retain newer input; completed creates reset their
  retained draft across remounts, including input typed during the request.
  Member additions remove successful member IDs from the latest selection.

- Integration forms retain their existing React Hook Form validation and
  mutation hooks. `shared/hooks/usePanelFormDraft` and typed collections in
  `integrations/hooks/useIntegrationDraft` preserve fields and provider wizard
  progress in memory, scoped by user, record/create id, provider and channel.
  Mail/Discord pending and completed steps use that same context lifetime.
  Cancel and navigation retain drafts; saves acknowledge submitted values and
  revision, and deletion clears only the selected user's record. New credential
  drafts never enter browser storage. Messenger keeps its existing preview
  storage contract alongside scoped memory snapshots.
- Call and Call Pro detail hooks take the selected integration ID directly;
  their panel forms close through the public `useSidePanel` API.

- Telegram reply selection uses the inbox `messageReplyState`; provider IDs
  come from `extraData.telegram.messageId` or the first outbound `messageIds`
  receipt. The existing conversation-change cleanup and user/conversation
  scoped session drafts apply to Telegram too.

- Apollo Client for all server state; GraphQL documents live next to the feature
  they serve and use `frontline`/module-prefixed operation names.
- `GET_MY_CHANNELS` backs the inbox navigation and is refetched after
  `ChannelAdd`. `useGetMyChannels` pins `sortField: 'name', sortDirection: 1`
  for every caller, so the list arrives ordered and all consumers share one
  cache entry — do not vary those variables per component or the query fans out
  into several network requests on the inbox page.
- `IChannel.scope` is nullable — channels created before the field existed
  return no value and must be treated as `team` (`channelScopeOf`).
- Channel types derive from the generated queries: `IChannel` is the
  `frontlineChannelList` row, `IMyChannel` the `GetMyChannels` row,
  `IChannelDetail` is `getChannel` and `IPersonalChannel` is
  `getPersonalChannel`; detail sections take `IChannelDetail`. Refetch the
  channel list as `frontlineChannelList` after a channel is added, edited or
  removed. `IChannelMember.member` is the core `User` selection; pass it to
  `MembersInline` through `toMemberUser` (`channels/utils/channelMembers`),
  which drops members without an `_id`. The `@/inbox/types/Channel` view type
  accepts a null `icon`; pass `icon ?? undefined` to `IconComponent`.
- The channel pickers search by the `name` variable of `frontlineChannelList`
  and `GetMyChannels`; neither query has a `searchValue` variable.
- `GET_MY_CHANNELS` selects `unreadConversationCount` but not
  `conversationCount`; each count costs the API a query per channel, so add one
  to the selection only when a surface actually renders it.
- Report card filters live in per-card Jotai atoms in
  `src/modules/report/states.ts`, keyed by `cardId`. Two cards never share a
  key, which is what lets a saved chart hold its own selection next to the
  default chart it was saved from. `useTicketChartFilterConfig` reads those
  atoms into the shape that is both saved and sent as query variables, and
  `useRestoreTicketChartFilters` writes a saved chart back into them once per
  mount.
- Jotai atoms for plugin-wide UI state (`channelCreateSheetOpenState`,
  hotkey scopes); `useQueryState` for URL-backed filters
  such as `channelId`; component-local state stays in `useState`. `Team inbox`
  has no sort control and holds no sort state — the order is whatever
  `getMyChannels` returns.
- `PIPELINE_CONFIG_SCHEMA.propertyFields` is a `useFieldArray` list whose array
  position is the display order — the API renumbers both `order` and
  `groupOrder` from that position on save, so nothing in this UI writes either
  value. Every reorder instead rewrites positions through `replace`, and
  switching a property on `insert`s it at the end of its own group's block
  rather than appending to the array. Group order is not stored per group
  anywhere: it is the order the groups' blocks appear in, which
  `TicketPropertyFields` seeds its local `groupIds` state from on first load.
  Each
  entry also carries the source property's `type` and `options`, taken from
  `useFields` when the property is toggled on; the API overwrites both from the
  current core definition on save, so never edit them in this UI.
- `useHelpCenters` applies the list's URL filters and owns its total count.
  Help center panels load independently through `useHelpCenterDetail`, so a
  filtered-out record remains addressable. `HelpCenterIndexPage` converts
  legacy `editId` URLs into `frontline:helpcenter` panel links.

- React Hook Form + Zod for every form (`CHANNEL_SCHEMA`); the
  Facebook message action schema is in
  `src/widgets/automations/modules/facebook/components/action/states/replyMessageActionForm.tsx`.
- `ReplyMessageProvider` is the single source of message-sequence state for the
  Facebook message action (`messages`, `maxMessages`, `addMessage`, form
  helpers); components read it through `useReplyMessageAction` rather than
  prop drilling.
- `useFacebookPostImages` owns the post composer's attachments (upload state,
  storage keys) and `useFacebookPostTargets` owns its channel and page
  selection; both live inside the sheet body, so closing the sheet unmounts the
  draft — the same reset-on-close behavior as `CreateBrand`.
- The mail thread keeps its page size in local state and passes it as the
  `limit` variable: "Show earlier messages" widens the window rather than
  merging pages, so the subscription's `refetch` keeps every loaded message and
  still picks up the new one. `previousData` backs the render while a wider
  window is in flight, so the thread never blanks. Whether the quoted part of a
  message and whether its remote images are shown are per-message component
  state and deliberately not persisted.

## Local Invariants

- Each saved article has exactly one mounted `ArticleDrawer` form. Its Media
  tab and the page's Content tab render only `ArticleMediaSlot`, which
  registers a DOM node in `articleMediaSlotsState` under
  `getArticleSlotKey(articleId, tab)`; `ArticleDrawer` portals its media fields
  inside `KbFormSheet` with the same submit/cancel handlers and upload/save locks,
  and Summary/Content (`contentTab`) there. Both form views share one React Hook
  Form provider and draft owner. Media renders inline only when the drawer has
  no Media tab (create flow); Summary/Content render inline only when the drawer
  has no Content tab.
  Never mount a second `ArticleDrawer` for the same article, because both
  would write the same draft key.

- `FRONTLINE_DASHBOARD_WIDGETS` must list only keys of `reportComponents`,
  `ticketReportComponents` or `facebookReportComponents` in its `group`; a
  renamed registry key orphans placed tiles (they show "no longer available").
  `config.tsx` imports only that definitions file, never the lazy registry.
- Every report card goes through `FrontlineCard`, so a header control added to
  a chart stays hidden in dashboard tiles automatically; anything a tile must
  show belongs in the chart body.

- Successful ticket removals publish confirmed IDs through `ticketRemovedIdsState`.
  Only the mounted title view reconciles the current panel and returns to its
  stacked parent; an older action completion must never navigate a newer record.
- Ticket delete confirmation starts before the mutation action's pending lock,
  because cancelling the public confirmation leaves its promise unsettled.

- Ticket entry points use the shared record panel; `TicketDetailLink` converts
  legacy `?ticketId=` links. Board overflow clicks open Detail without a legacy
  `tab` query parameter; selecting Properties is shared panel navigation.
- Closing or deleting a stacked ticket returns to its parent with `back()`;
  only an unstacked ticket closes the panel.
- A successful ticket deletion evicts every cached `getTickets` list, the deleted
  `getTicket(_id)` detail and its normalized `Ticket` entity before returning to
  the parent record. Detail subscriptions clear their result on deletion.
  Customer and company ticket queries can be
  inactive while a stacked ticket is open, so refetching active queries alone
  leaves stale tickets in those contact sections.
- `useCreateTicketRecord` uses URL channel/pipeline defaults only on `/frontline`
  and `/frontline/*` routes. Explicit ticket/contact defaults work on every route.
- Ticket create drafts use the plugin-owned `shared/hooks/usePanelFormDraft`
  and `ticketFormDraftsState`, keyed by signed-in user and the new-ticket slot.
  `useTicketCreateSession` keeps the slot generation, accepted defaults and
  pending request in `ticketCreateSessionsState`. Its generation survives
  remounts and changes on confirmed discard/replacement or an untouched
  successful create. Draft removal rebuilds the string-keyed state immutably
  without dynamic property deletion. Save admission and busy state use that shared request
  identity. Stale completions cannot acknowledge a newer session; newer edits
  retain their original create defaults. Only the currently mounted owner
  receives successful-create navigation.
  Form values include description JSON, custom properties and contact defaults,
  so Activity, row navigation and reopening restore unsaved edits. Explicit
  Cancel or replacing unsaved values requires affirmative `useConfirm` approval.
  Until approval the accepted draft, including its
  contact associations, stays active. Dismissal does not reset any values.
- A ticket create response updates the cache and reports success, but opens the
  created record and calls the draft's `onComplete` only while that create
  request still belongs to the active draft. Closing, unmounting or accepting a
  replacement draft invalidates its pending completion; dismissing a replacement
  prompt does not.
- The ticket record panel preserves the locked status-changed date chip from
  legacy detail, sharing `formatDateLabel` with the ticket date selects.
- Ticket drafts display linked customer/company names through the public inline
  contact components. The create form has no scoped Escape close handler, so
  Escape dismisses only the upper editor, select or confirmation layer;
  `TicketPageEffect` restores the page's `C` scope when a draft closes or saves,
  including after a nested filter/table popover has changed the previous scope.
- Ticket draft and detail contact labels reuse the existing root
  `customer-label` / `company-label` translations with `keyPrefix: ''`; draft
  replacement confirmation similarly reuses `discard-draft`. Keep these calls
  on keys present in both gateway catalogues instead of adding English defaults.
- The ticket panel title owns its `TICKET_CHANGED` subscription; other panel
  views call `useGetTicket({ subscribe: false })` and receive Apollo cache updates.
  `TicketDetailPage` has no panel title, so its own `useGetTicket` keeps the
  default subscription.
- `TicketPanelDetail` composes the fields and description sections that
  `TicketPageFields` and `TicketPageDescription` render on the ticket page; the
  description section memoizes attachment normalization by `ticket.attachments`
  so unrelated ticket updates do not reset an in-progress upload.
- Ticket attachments use the public `useErxesUpload().uploadFile` API and settle
  every file in a batch, including rejected and oversized files. Clear uploading
  state in `finally`, report failures, and save successful files once alongside
  the latest ticket attachments through `toAttachmentInput`. Disable removal
  during uploads and saves. `ticketAttachmentOperationsState` owns the busy lock
  and current attachment list per signed-in user and ticket across uploader
  unmounts, permission reloads and Activity navigation. Every save merges against
  that current list so a later removal keeps new uploads and a later upload
  cannot restore a removed file.
  Persist removals through `Attachments.Root.onRemove` before changing the local
  list; failed saves must keep the attachment visible and available for retry.
- The ticket attachment picker composes `Dropzone`, `DropzoneEmptyState` and
  `DropzoneContent`, accepts up to ten files per batch, and applies the configured
  file-size limit. Valid selections upload automatically; failed files stay in
  the picker for an explicit retry, and preview object URLs are released.
- Readonly ticket Stream players reuse Frontline's parsed URL validation from
  `getTelegramStreamPlayer`, require a trusted HTTPS customer Stream origin,
  and render through the existing `TelegramMessageAttachments` player with its
  sandbox and open-player link. The hosted player retains its origin for playback;
  unverified-media reveal and
  fullscreen stay unchanged. Other URLs fall back to native attachment rendering;
  repeated stored URLs render once with URL-based keys.
- Help Center image selections use `KbImageUpload`, composed from the public
  `Dropzone` and `useErxesUpload().uploadFile` API. Valid files capture the current
  draft writer before storage starts. Completion merges into that user/record
  draft across Activity remounts;
  explicit discard, deletion and user-session changes invalidate that writer.
  Replacement or removal invalidates older uploads for that image field across
  remounts, while other image fields retain their independent completions.
- The Save button and submit admission reject pending image uploads. Network or
  server failures settle the captured operation without replacing the old image;
  oversized files show an error before capture. Retry and Cancel remain usable.
  The completed image must be in the form before its configuration is saved.
- Confirmed Help Center deletion IDs are reconciled by the mounted title view
  against its current record; an earlier deletion must not close a newer panel.
- Settings scope hooks run before title, actions, loading and empty-state
  returns, and record panels memoize their channel/pipeline context values.
- Encoded settings draft IDs retain the host's Activity tab because the host
  recognizes only literal `new` as its tab-free draft view. Draft Activity
  renders a return action rather than an existing-record activity query.
- Pipeline Properties keeps the existing wide `Sheet.View` layout editor and
  public `PropertyAddSheet`. `SettingsLocalPanel` uses `RecordSidePanel` for
  nested field editors; its Escape handler defers to open dialogs, menus and
  listboxes. `FormDndProvider` confirms switching or closing a dirty field.
  Wizard submission, Cancel and step navigation, and field dragging, are
  disabled while a field editor is dirty; confirming the field clears that guard.
  New fields retain their open request until their editor is active, including
  after a cancelled switch. Description edits mark the field dirty before HTML
  serialization finishes; only the latest serialization updates the draft.
- Channel, response, pipeline, status, ticket-config and member saves use
  `usePanelFormDraft` request tokens scoped to their draft atom and record key. Pending state survives Activity remounts,
  failure releases it for retry, and an older completion cannot release a newer
  request. Completion navigation belongs only to the mounted originating
  session. Edits with newer input stay open; completed creates clear the draft.
  Ticket status mutation wrappers forward caller error callbacks as well as
  success callbacks and show their own error toast only without a caller handler.
- Channel, pipeline General and status edits submit only dirty fields. Response
  edits reread the current record for the API-required name and omit untouched
  content. Ticket config saves reread the pipeline's current config and require
  confirmation before replacing a config changed since the draft began.
  A new-config panel checks the pipeline over the network before showing a
  blank editor, and replaces its panel URL with the existing config when found.
  The submit path repeats this check, so a stale new-config draft cannot replace
  a config created in the meantime. Config form defaults strip Apollo metadata
  and initialize built-in field controls, so viewing one does not create a draft.
- Member selection is disabled during a save, including across remounts.
  Successful additions remove submitted member IDs from the retained selection.
- Settings removal callbacks close only the exact active record while their
  owning hook remains mounted. Pipeline deletion requires a successful
  mutation payload; cancellation or failure leaves the panel open. Its mutation
  and current-panel reference belong to the row cell, outside popover content,
  so confirmation can dismiss the menu without losing completion handling.
  Panel references used by removal callbacks synchronize after committed renders.
- Existing channel records never show a create title when loading fails.
  Ticket configuration panels display query failures in their unavailable state.
- Channel create completion closes and navigates only while its originating
  create panel is mounted and active.
- Saved channel drafts are keyed by channel ID and survive Activity, record
  switches and refetches. Update completion may close only its mounted editing
  session with no input newer than the submitted values. Cancel clears that
  channel's draft; a failed update retains it for retry. Channel submission awaits
  the mutation and keeps submit controls disabled until it settles.

- Integration panel registration, the federation expose and the named panel
  export must stay aligned. Provider create/edit entry points use the shared
  side panel and its `IntegrationRecordForm` provider dispatcher.
- Facebook, Discord, and Mail create flows require a returned integration id
  before completing. Facebook and Instagram consume their OAuth-return account
  after draft restoration, preserving the existing page-selection resume flow.
  Discord creates selected channels sequentially and retries only unconfirmed
  channels after partial setup; blocked Facebook popups release the login action for retry. Mail submit
  itself requires the sending confirmation step and successful readiness, and
  readiness query errors expose retry without clearing the fields.
- Telegram setup separates field and webhook-status markup from its mutation
  handlers; presentation changes must retain recovery and callback precedence.
- Messenger edit saves capture their submitted atom revision and acknowledge
  only when no newer revision exists. Fresh server reads merge only user-edited
  leaves over current defaults, including brand and ticket config selections;
  untouched message languages and bot settings survive a save. Source refreshes
  never replace another active Messenger's atoms or reset its wizard step.
  Field forms accept refreshed atom values and publish only user field changes.
- Messenger, Call, Call Pro and social creates share context-keyed request
  ownership and created IDs. Messenger records its ID before saving settings,
  so a later settings failure retains the input for retry against that ID.
  Navigation and draft cleanup require every configuration write to complete;
  retry updates the existing record instead of creating a duplicate.
  Pending Messenger creation blocks its wizard. Completed creates open the saved
  integration even after an Activity or close/reopen round trip.
- Telegram saves use retained pending tokens across remounts. Successful connects
  open the saved integration, and post-connect refreshes cannot repopulate a
  cleared new-bot draft. Failed linking or webhook setup retains progress for retry.
- Facebook and Instagram share context-scoped request ownership and confirmed
  create results. Handlers reject pending or completed repeats; a live remount
  observes success and closes/resets the completed setup. Pending ownership
  survives unmount; confirmed-session unmount clears its snapshots; a failure
  releases only its own request and preserves the fields for retry.
- Messenger configuration keeps one controlled form state across bot, ticket,
  and knowledge-base tabs; its persistent-menu and automation selectors use
  the existing controlled form fields.
- Call Pro and Facebook edit text inputs register directly with React Hook Form and show
  validation through `PanelFormRow.error`; controlled brand selectors retain
  `Form.Field` and their existing provider change handlers.
- Integration panel name and brand rows reuse `IntegrationNameField` and
  `IntegrationBrandField` in `integrations/components/IntegrationFormFields.tsx`;
  provider forms retain their registered/controlled inputs, selector variants,
  row placement, descriptions and validation feedback.
- Use the shared `PanelFormLayout`, `PanelFormRow` and
  `PANEL_INPUT_CLASS_NAME` for integration panel form layout; keep validation
  and saving in the existing provider forms and hooks. Reuse
  `shared/hooks/usePanelFormDraft` for forms and the typed collections in
  `integrations/hooks/useIntegrationDraft` for provider wizard state. Never
  persist new credential drafts to browser storage or duplicate provider rows
  and footers. Navigation and Cancel preserve drafts; explicit replacement
  or discard must require a user choice.

- `useIntegrationTypeColumns` returns memoized columns. A fresh `cell` function is a new component type to `flexRender`, so unstable columns remount every cell on any URL change; the bot Sheet inside the Bot cell then remounts while Radix's body `pointer-events: none` is set and records `none` as the original, locking the next page.
- Integration create and remove stay visible until the list has caught up: the Facebook setup panel closes only after `addIntegration` succeeds (with `awaitRefetchQueries`), and `useIntegrationRemove` puts the id in `removingIntegrationIdsAtom`, which `IntegrationRecordRow` dims and locks and `NameField` marks with a spinner until the refetch lands or the mutation fails. Removal settlement clears only that integration's pending marker.
- The integration list's Bot cell resolves its page from `FacebookGetIntegrations`, not `Integrations`; every Facebook integration create or repair refetches both, or a new row shows "No single page" until reload.
- Persistent menu and ice breakers are optional: the bot form never fills a
  default item, and an empty list is saved as empty. `buildMessengerProfilePreview`
  mirrors the server rule — Get Started joins `items` only when there is a user
  menu item — and keeps `getStartedTitle` apart for the welcome-screen button.
- An AI reply seed always ends in a Facebook or Instagram reply action: the
  `aiAgent` node only writes text. `FacebookBotAiReplyDialog` and
  `InstagramBotAiReplyDialog` block when another **active** automation on the
  bot already answers any text (`directCatchAll`) or any post (`anyPost`); a
  draft one is shown, never blocking.
- Instagram history includes internal notes in the same paginated timeline.
  Match live events and fetched rows by `_id` or Meta `mid`/`providerData.messageId`;
  merge all message fields so deletion, receipt and reaction updates remain
  visible without duplicates. Keep `subscribeToMore` in a ref and allow only
  one pagination request at a time, as in the Facebook message hook.
- Instagram replies and forwards read `extraData.instagramDelivery` with
  `readInstagramDelivery`. Like Facebook, partial delivery leaves only unsent
  attachments for retry; an acknowledgement followed by a history failure
  warns against resending accepted content.
  The composer builds this feedback through `getPartialDeliveryFeedback`;
  preserve the distinct remaining-attachment and accepted-message warnings
  for both Facebook and Instagram.

- Relation widgets go only through contacts: each lists the records whose
  own `customerId` / `companyId` is the host's customer or company
  (ui-modules `getHostContacts`: the host itself when it is a contact, else
  the first of `customerId(s)` / `companyId(s)` from `IRelationWidgetProps`),
  read with this plugin's own list query, the host left out. "+" creates a
  record with those contacts through its create mutation. No core relation
  is created or read for record ↔ record or record ↔ contact links, and there
  is no "choose existing" picker.
- Conversations belong to a customer by `customerId`, not by relation: the
  conversation relation widget lists the host customer's conversations
  (`getHostContacts`) through `useConversations({ variables: { customerId } })`
  and reads no relation, also on a ticket host.
- Preview iframes load plugin routes with `?inPreview=true` (messenger
  `settings/channels/erxes-messenger-preview`, `settings/forms/form-preview`,
  `forms/preview`). `FrontlineSettingsLayout` and `IntegrationsMain` render
  their children without `AppLayout` when that flag is set, matching core's
  `DefaultLayout`; a new layout wrapper must honor it too.
- `TICKET_CREATE_LAYOUT_SYSTEM_CODES` in `modules/ticket/constants/createLayout.ts`
  mirrors the backend list; a code added on one side must be added on the
  other and get a renderer in `TicketCreateSystemField`.
- The ticket detail's Properties tab (`TicketPipelineProperties`) is
  Settings → Properties as is: every property with `isVisible !== false`, in
  its own group. The pipeline and its create layout never move or hide a
  field there, so a field has one home whatever the pipeline.
- A create-form cell shows only when Settings → Properties allows it on create
  (`useSystemFieldRules(..., 'create')` / `field.isVisibleToCreate`), whatever
  the pipeline layout says.
- `inboxCustomersSharingEmail` uses core `customers(searchValue)`, which is a
  fuzzy search; `useCustomersSharingEmail` must keep only exact,
  case-insensitive matches on `primaryEmail`/`emails` and drop the current
  customer. `conversationDetail.customer` carries `emails` for this, because
  widget-typed emails held by another customer are never made primary.
- `usePipelineConfigForm` and `SelectTicketConfig` take the channel (and
  pipeline) from their caller first and the route only as a fallback; hosts
  outside the pipeline pages must pass them.
- Integration row actions live in `IntegrationActionsMenu({ integration })`
  and read the kind from `integration.kind`, never from the route; action and
  repair components take `integration`, not a table `cell`. Every supported
  provider edits through the shared integration record panel. Its edits take
  the channel from the loaded record, never from the route. Messenger Add
  clears the edit identity even while detail is loading, and edit hydration
  must match both the requested id and the active editor.
- Integration create/update/delete/repair/move mutations refetch
  `ChannelIntegrationsPeek` alongside `Integrations` — including
  `useIntegrationAdd`, the Facebook and Instagram setups and Telegram's
  refresh — because the channel workspace rail reads its Connected/Available
  groups from it.
- `ChannelIntegrationsPeek` never selects `instagramPage`: that resolver calls
  Graph with a user token and spends the shared app quota.
- Customer media is recognised by its URL (`isUnverifiedAttachment` in
  `ticket/hooks/useUnverifiedAttachments.ts`): uploads here are storage keys
  read through `read-file`; anything else came from a conversation and is
  covered until revealed. Never autoplay it.

- The plugin owns its whole app sidebar. `src/modules/FrontlineMain.tsx` (the `./frontline`
  expose) wraps its routes in `erxes-ui` `AppLayout` (`id="frontline"`) with
  `FrontlineSidebar`. Core-ui draws only the top `CoreTab` bar; `navigationGroup` in
  `src/config.tsx` supplies just the tab name, icon and `defaultPath` and takes
  no `content`/`subGroup`.
- `FrontlineSidebarFooter` pins a Settings link to the bottom of the app
  sidebar. The plugin owns its settings at `/frontline/settings/*`, served by its
  own entry: the entry's top-level `<Routes>` sends `settings/*` to
  `FrontlineSettingsLayout` (`src/Sidebar.tsx`, an `AppLayout` titled
  "<Plugin> settings" whose sidebar starts with a sticky core-style "Exit settings" row linking back to the app; no footer link) and `*` to the app
  `AppLayout`. Settings pages render inside `PluginSettingsRoutes`
  (`ui-modules`), which also serves `tags` and `properties/*` scoped to
  this plugin's types; the settings sidebar appends
  `PluginSharedSettingsNavigation`, which lists Tags/Properties only when the
  plugin registers those types. Core organization settings never list
  plugin settings, `config.tsx` has no `settingsNavigation`, and there is
  no `./frontlineSettings` expose; old `/settings/frontline/…` URLs are redirected
  by core. The settings navigation renders no `Sidebar.GroupLabel`.
- Page header breadcrumbs follow the shared pattern: crumbs are default ghost `Button`s (no `font-semibold`), the first crumb carries a 16px icon in the default text color, crumbs are separated by `Separator.Inline` or `Breadcrumb.Separator`, and settings pages carry no favorite toggle.
- The conversations filter bar header (`ConversationsHeader`) uses
  `bg-background`, matching the host's `PageHeader` and `PageSubHeader`, never
  the sidebar tint.
- Expandable navigation rows end in the host sidebar's chevron:
  `IconChevronRight` (`size-3.5`, muted) inside a span that rotates 90° when
  open, never a filled caret, so the rotation stays on the compositor and
  matches the main sidebar. Expandable group trigger buttons use `rounded`
  like `Sidebar.MenuButton`.
- The Team Inbox unread `NotificationCount` badge in `FrontlineNavigation.tsx`
  stays the same compact size as the host's My inbox count
  (`h-5 min-w-5 rounded-full px-1.5 text-[11px] tabular-nums`).
- Page-level side menus render `Sidebar.Panel` from `erxes-ui`, which keeps its
  own open state (`sidebarPanelOpenState`), separate from the plugin's
  `AppLayout` sidebar. Never stack two headings: a menu without a heading passes one as
  `label` (header row with the heading, optional `actions` and the collapse
  toggle); a menu that starts with its own heading row (group label, collapsible
  or accordion trigger) omits `label` and ends that row with
  `Sidebar.PanelTrigger`. Keep `<Sidebar collapsible="none">` for sidebars
  inside sheets and dialogs.
- Telegram consumes existing message/attachment/poll contracts and adds only
  optional `extraData.telegram` display metadata. Use native message actions
  and reply previews. Telegram poll labels name Telegram; other providers keep
  their defaults. Observed Telegram reactions do not enable send-reaction UI.
- Keep Telegram linkification, authenticated preview lookup and Stream-origin
  validation inside its module. Quotes render literal provider text. Never
  put Telegram bot tokens or token-bearing download URLs in browser data.
- Telegram setup keeps loading, failed-read, missing-record and editable states
  mutually exclusive. Callback messaging prioritizes a saved webhook, then a
  failed status read, then a detected public address, then local configuration.
- Reconcile a saved Telegram bot with the server before retrying inbox linking;
  a lost mutation response may hide an already-committed integration.
- Telegram chat-label loads explicitly settle both success and rejection;
  failed metadata reads preserve existing labels or the inbox/customer fallback.
- Telegram attachment selection enforces both the configured upload limit
  (20 MiB by default) and 50 MiB total across uploaded and pending files.
  Immediate refs must account for rapid selections before the next render.
- Cloudflare Stream players use the validated cross-origin host and a sandbox
  permitting scripts, their own origin and presentation, without top navigation.
- Telegram bot reads and saves share the `frontlineTelegramBotFields`
  fragment in `integrations/telegram/graphql.ts`, spread by name.
  `TelegramBot`, `TelegramWebhookInfo` and `TelegramChat` derive from the
  generated query types. Link cards select the `TelegramLinkPreview` fields and
  map them to the inbox `IMessageEmbed`, turning a null `description` or
  `image` into `undefined`. Setup fails with `failed` when the created
  integration comes back without an `_id`.
- Telegram suppresses automatic response-template suggestions while typing;
  the explicit template selector remains available. Preserve other providers'
  composer behavior, Facebook partial-delivery recovery, Instagram error
  feedback and stale-send/draft guards.
- The inbox composer scopes response templates to the conversation's channel:
  `useResponseTemplateSuggestions` takes `channelId` and the toolbar's
  `ResponseTemplateSelector` takes `defaultChannelId`, both fed from
  `integration.channelId` in the conversation context. The selector keeps its
  channel filter editable, so an agent can clear it or pick another channel,
  and re-seeds it whenever the conversation changes. A conversation without an
  integration channel falls back to every template.
- `/` belongs to the BlockNote slash menu, which floats at z-index 3000 above
  every `Popover`. Template suggestions are therefore disabled while that menu
  is open (`isSlashMenuOpenState`) and a typed value starting with `/` is never
  searched. Templates are reached by typing matching text or through the
  toolbar's `ResponseTemplateSelector`.

- The inbox and ticket composers pick their mode through the one
  `ComposerModeTabs`; a composer that separates a customer reply from an
  internal note reuses it rather than a single toggle, and internal mode is
  always drawn with the `warning` colour. The one exception is a mail
  conversation: its replies go through the mail compose box, so `ComposerShell`
  shows a static warning-coloured Internal Note label there instead of the tabs.
- `TicketFields` must not save the description just because a ticket was
  opened. Plain-text (legacy v2) descriptions are converted to blocks with a
  fresh `crypto.randomUUID()` per block on every parse, so a re-parse never
  equals the loaded content; the save effect skips while the debounced content
  is still the loaded reference (`loadedDescriptionRef`) and only writes after a
  real editor change.
- On the form builder's Callout step, turning **Skip callout** on dims the
  callout fields the way 2.x's `LeftItem $deactive` did: they sit in a
  `<fieldset disabled>` with `opacity-30 dark:opacity-50 cursor-not-allowed`
  (50% in dark mode, where 30% reads as black), and its children get
  `pointer-events-none` so the image `Dropzone` (which has no `disabled` prop)
  also refuses drops. `[&_:disabled]:opacity-100` cancels erxes-ui's own
  `disabled:opacity-50` so the fade is applied once. The switch stays outside
  the fieldset, and turning it off restores the fields with their values
  intact.
- The form builder's General step ends with **Channel** and then **Save as
  customer**. The switch uses the plugin's labelled-row pattern (as in
  `HelpCenterGeneralTab`'s `FeatureSection`): the uppercase `Form.Label` and its
  description on the left and the `Switch` on the right, so it reads like the
  step's other labelled fields.
- Form-field option and logic rows keep editor-only identities while their
  values change or preceding rows are removed. These identities are not saved.
  Add/remove handlers in `src/modules/forms/components/FormFieldDetail.tsx`
  update row identities together with the corresponding draft values.
- Submission tables render date, checkbox, and select answers in separate cells.
  Checkbox arrays retain empty entries in their count; select arrays omit empty
  labels. Malformed dates and unparseable select strings remain visible.
  Keep these parsing rules distinct when changing cell layouts.
- Form field conversion keeps the existing field ID and answers. The field
  sheet offers text/textarea ↔ customer name, description, email or phone,
  number ↔ customer phone, and date ↔ customer birth date. Saved conversions
  carry `expectedType`; incompatible answers, linked custom fields and stale
  edits are rejected by `frontline_api`. Changing type resets the validator;
  returning to the original type restores its stored validation and validator,
  including legacy `input` fields, and clears `expectedType`. Changes to an
  existing field's type or page, changes to existing step orders, and new step
  keys added to stored steps select the atomic save path. A present but malformed
  `steps` value also requires an atomic save. When steps are absent, compare
  against the inferred field-page layout; unchanged layouts and forms without
  fields retain the ordinary save path.
  Any newly selected validator is also checked against saved answers. Other
  field shapes are not offered for conversion.
  Type/rule selection checks saved answers before Confirm; stale, failed or
  pending checks cannot enable it; loading failures for the stored form also
  block confirmation and offer retry. Incompatible answers appear as a count,
  with an optional searchable review using `ScrollArea` and the existing
  intersection-observer pattern to append 20 answers at a time. Loading more
  retains visible answers; failures offer retry, repeated scroll events do not
  duplicate requests, and changing target or search resets the list. Responses
  belong to a specific review request, even when a search is later repeated.
  Search runs on explicit
  submission to avoid rescanning large forms on every keystroke. When the
  target is a customer field and every answer is compatible, the check also
  shows how many existing customers will have the answer copied to an empty
  profile field on save (`customersToFill`) and how many keep the value they
  already have (`customersKept`); `frontline_api` does the copy. Server
  deadlines leave the draft intact and offer retry. Conversion messages and
  field-type labels use the plugin-owned `frontline-form-conversion` English
  and Mongolian namespace, loaded from `modules/forms/locales/conversion.*.json`;
  server error reasons are translated by code.
  Saving awaits the field mutation before clearing the draft, then invalidates
  form and submission queries. Submission columns use current form fields and
  field IDs, including unanswered fields and distinct fields with equal labels.
  Invalid stored dates render as their original value instead of breaking the
  submissions table or detail panel, including its creation-date title.
  Select-answer cells stringify only scalar fallbacks; object answers are
  normalized as JSON before the table renders them.
  Conversion and page-layout saves send metadata as `formChanges` in the field
  mutation so failure rolls back both; these saves require transaction-capable
  MongoDB. Other edits retain their existing path. A busy/stale atomic save
  keeps the draft and asks the author to retry.
  Builder drafts are keyed by form (or create/channel scope) in tab-owned
  `sessionStorage`, with `FormDraftScope` gating children until the scope changes.
  New-form drafts survive reloads in that tab; opening an existing form still
  seeds its saved definition. Tabs cannot overwrite each other's drafts.
  Seeding an existing form places every saved field in an editor step
  (`groupFieldsIntoSteps`): saving sends any stored field missing from the
  editor as `removedFieldIds`, which deletes it and orphans its submissions.
  Forms without `leadData.steps` get one step per explicit page, or one step
  when all fields lack a page. A missing `pageNumber` always goes to the first
  step, including when saved pages start at zero; unmatched pages do likewise.
  Match fields to saved step orders before numbering editor steps from 1
  without gaps or duplicates; preserve step keys, names and field IDs.
  Assign missing or invalid orders to unclaimed field pages in
  ascending order, using stored step-key order; explicit numeric orders keep
  their mappings. Empty steps use the next unused positive order.
  This keeps public-form navigation usable after saving malformed step orders.
  Previews use the editor's unique BroadcastChannel and validated snapshots;
  both embedded and new-tab previews use `/frontline/forms/preview?draft=…`.
  Preview state is in memory and cannot write back into the editor's draft.
- Segmented `ToggleGroup` choices in the form builder (General step's
  Appearance and Load type, the field sheet's Field width and Validation) give
  every `ToggleGroup.Item` `flex-1` so the segments split equally; `flex-auto`
  sizes them by label length.
- In the form builder's field list, the whole field row is the drag source:
  it leads with an `IconDragDrop2` drag hint, shows a
  `grab` cursor, and while dragging lifts with `shadow-lg` and a `primary`
  border/ring. A single click anywhere on the row opens that field's
  `FormFieldDetailSheet`, which is where its label and other attributes are
  edited; there is no inline rename. `FormDndField` skips the
  click when the pointer moved at least the `MouseSensor` drag distance (10px)
  since pointer-down, so dropping a dragged field does not open its sheet. The
  row's `...` trigger and the dropdown content stop click propagation, so menu
  actions such as **Remove Field** never reach the row's click handler.
  The row `div` carries only the sortable ref and `listeners` (no role or
  handlers); its icon and label sit in a native `<button>` that is the dnd-kit
  activator (`setActivatorNodeRef`, `attributes`), with the `...` menu as a
  sibling (its `DropdownMenu.Trigger` is `asChild` over the `Button`) so
  buttons never nest. On that button **Enter** opens the sheet (its
  keydown is kept from the `KeyboardSensor`, and during a keyboard drag it is
  left to drop instead), while **Space** picks the field up, arrows move it and
  **Space** drops it; Space's keyup is prevented so it never clicks the button.
- The form builder runs under two route families — `frontline/forms/*` and
  `frontline/settings/channels/:id/forms/*` — and tells them apart by the `id`
  route param, never by a flag. `FormsCreateButton`, `FormMutateLayout`'s cancel
  and `useFormMutate`'s post-save navigation each read `useParams().id` and fall
  back to the `frontline/forms` path when it is absent; a new builder surface
  must keep that fallback or it will strand the user in settings.
- `useFormMutate` resolves the channel for a create as
  `formDetail?.channelId || setup state channelId || :id param`. The setup
  state's `channelId` comes from `formSetupValuesAtom`, which exposes it beside
  `formValues` because `formsAdd` takes `channelId` as its own argument — do not
  fold it into `formValues`, the edit path spreads those straight into
  `formsEdit`.
- A channel change on a resource goes through `channelMoveResources`, never
  through the resource's own edit mutation. The move mutation is the only path
  that validates the destination and cascades a pipeline's tickets and a form's
  lead integration. The one remaining exception is the inline `Channel` cell on
  the global `/frontline/forms` table, which still writes `formsEdit`.
- `MoveToChannelDialog` owns its `open` state in the row cell, outside the
  `Popover` / `DropdownMenu` content. Rendering it inside the menu content
  unmounts it the moment the menu closes and the dialog never appears.
- `FormStatus` is shared by the forms and surveys surfaces. Its `BarItem` and
  `View` default to `['active', 'archived']`; only the surveys sub-header
  passes `statuses`, so adding a status there must never change the forms
  filter. Its `Badge` keeps rendering the raw status string, and an unknown
  status falls back to the neutral dashed-circle badge.

- `CONFIG` keeps a top-level `icon` alongside `navigationGroup.icon`. The host
  reads only the top-level one for a `frontline:*` notification's avatar in My
  Inbox, and renders nothing when it is missing.
- A form's `leadData` may be `null` (forms written without the builder), so
  `formSetSetupAtom` reads it null-safely, falls back to the default
  `Initial step` when it has no steps, and places a field without
  `pageNumber` on page 1 — never dereference `payload.leadData` directly.
- Any new call atom created with `atomWithStorage` must also be reset in
  `ClearCallCacheButton` (`call/components/CallSipActions.tsx`), otherwise the
  clear-cache action leaves stale call state behind. `callConfigAtom` is reset
  last, after `callSelectConfigDialogAtom` is set to `true`, so the picker opens.
- Which call integrations are switched on is `callEnabledIntegrationIdsAtom`
  unioned with `callConfigAtom.inboxId` while it `isAvailable`; read and change
  it only through `useCallEnabledIntegrations`, so the switches and `Call from`
  never disagree. The union keeps a config chosen before multi-toggle existed
  switched on.
- The call widget popover sits at `z-100` and `Select.Content` portals to
  `body` at `z-50`, so any select inside the widget must raise its content
  above the widget (`SelectPhoneCallFrom` uses `z-110`), or its list opens
  hidden behind it.
- `SipProvider` restarts its JsSIP user agent in place when `host`, `port` or
  `user` change, so a `Call from` change to different SIP credentials
  re-registers and one on the same credentials keeps the live connection. Never
  force a `key` on `SipProvider`: `CallWidget` renders inside it, and a remount
  runs the widget's `IDLE` effect and closes the widget. Its `useSip()` context
  carries call controls plus the `answering`, `muted` and `held` flags;
  frontline_api has no active-session contract, so there is nothing to register
  a device or tab against.
- `RecordTable.Provider`'s container is `overflow-hidden`, so a table that is
  not wrapped in a scroll area clips every column past the viewport instead of
  scrolling. The help center and its categories tables paginate by page, not by
  cursor, so they need an explicit `RecordTable.Scroll` wrapper — only the
  cursor-paginated tables get a scroll area for free from
  `RecordTable.CursorProvider`.
- This migration deliberately changed **no** user-facing wording: the drawer,
  its tabs and the table keep the exact `kb-*` i18n keys and English fallbacks
  they had when a help center was a knowledge base topic. Renaming a label is a
  separate, explicitly-asked-for change — an API migration must not drift the
  copy, especially not onto new keys the gateway locales do not carry, which
  would silently drop non-English users to the English fallback.
- A help center's settings are **not** a client portal's. `core-api` owns
  `ClientPortal` (portal users, auth, OAuth) and `core-ui` edits it under
  Settings; this surface owns `HelpCenterConfig` through `helpCenterConfig*`
  operations. `getClientPortals` is read for exactly one thing — the website
  picker's options — and never written: never point a help center write at
  `clientPortalUpdate`, and never name a help center field `clientPortal*`.
- Every help center read and write goes through one fragment,
  `HELP_CENTER_CONFIG_FIELDS` on `HelpCenterConfig`, shared by
  `frontlineHelpCenterList`, `frontlineHelpCenterDetail` and the
  `helpCenterConfigUpdate` mutation. Because the mutation selects the same
  fragment, Apollo normalizes the result onto the cached record and every
  surface updates without a refetch — never narrow one of the three selections.
- `helpCenterConfigUpdate` replaces the whole config, so an inline cell can
  never send only the field it changed. `useEditHelpCenter` rebuilds the full
  input from the cached record through `toHelpCenterConfigInput`, applies the
  patch on top, and refuses the write when `title` would end up empty. `title`
  is the only required field — `brandId` is optional, and a brand-less help
  center stays inline-editable.
- Help center save feedback uses its own `help-center-saved`,
  `help-center-created` and `help-center-needs-name` keys in
  `useSaveHelpCenter` and `useEditHelpCenter`; never reuse the knowledge base
  `kb-topic-*` keys, whose defaults say "Topic".
- The table's ticket channel/pipeline/status cells reuse the ticket module's
  `Select*` components in their `table` variant, but pass their own
  `onValueChange` — those components' roots save onto a ticket, and
  `SelectStatusTicket`'s needs an `id`, so the status cell composes the provider
  itself the way `HelpCenterGeneralTab` does.
- A help center's ticket target is a channel → pipeline → status chain, so
  changing a level clears the levels under it — `useEditHelpCenter` does this
  for inline edits and `HelpCenterGeneralTab` does it through `form.setValue`.
  The forms card has its own chain: a frontline form belongs to one channel
  (Settings → Channels → Forms), so the Forms picker only offers
  `formChannelId`'s forms, is disabled without a channel, and changing
  `formChannelId` clears `formIds` — in the drawer and in `useEditHelpCenter`.
  `formChannelId` is independent of `ticketChannelId`; the two channel selects
  are deliberate. The forms card has no switch of its own: it follows
  `ticketToggle`, and its channel is optional — no channel means no forms.
  The drawer has no CMS card: picking a CMS needed the content plugin's
  `contentCMSList`. The help center's own `cmsId`, `cmsAppToken` and
  `cmsConfigs` stay in the form untouched — `toHelpCenterConfigInput` loads
  them, the form is not registered with `shouldUnregister`, and
  `useEditHelpCenter` spreads them back — so saving never clears a CMS the
  public help center app still reads.
  The API blanks a switched-off feature's whole group in
  `normalizeHelpCenterConfig`, so a disabled feature never keeps stale
  configuration no matter which surface saved it.
- `HelpCenterDrawer` is a form body using horizontal `Tabs` and `PanelFormLayout` — **general** and
  **appearance** always, plus **embed** and **domain** while editing
  (`HELP_CENTER_TABS` vs `HELP_CENTER_CREATE_TABS`, because a config must exist
  before its script or domain is worth showing): general stacks full-width cards in a fixed order — general
  settings (name and client portal side by side, then description), knowledge
  base,
  tickets, forms, and CMS. Each feature card keeps its
  switch row on top and lays its fields out in a two-column grid under a
  divider, and `FULL_WIDTH_SELECT` stretches every select to the `h-8` input
  height, so the two columns line up. Embed renders the knowledge base module's
  `TopicEmbedTab` for the topic this help center publishes (`kbTopicId`), and
  falls back to a `select-knowledge-base-topic` line until one is picked — it
  holds no field of its own and saves nothing. Appearance owns the published
  site's whole look — logo and favicon, the six main colours, fonts with their
  text and link colours, the three form-element colours, this help center's own
  accent colour and cover image, the header's wording, the footer's content, and
  the raw header/footer HTML. The form keeps its selected tab locally;
  General and Appearance stay mounted while hidden, so validation and input
  survive tab switches. `HelpCenterGeneralTab` composes `Form.Item` with the
  public `PanelFormRow`; its fields do not depend on knowledge base panel
  layout helpers. Invalid submits select the tab for the first error
  through `HELP_CENTER_FIELD_TAB`.
- The appearance tab's Header card edits `header` through
  `HelpCenterHeaderFields`, which renders `HELP_CENTER_HEADER_FIELDS` as plain
  inputs whose `placeholder` is the published site's own built-in wording — a
  blank field means "keep that label", so the card never pre-fills a value. The
  knowledge base and ticket tab labels are deliberately absent: they are
  `kbLabel` / `ticketLabel` on the General tab, beside the toggles that gate
  them.
- Footer columns render as an `Accordion` (`type="multiple"`, controlled) so a
  long footer stays scannable. The trigger shows a live heading and link count
  through `useWatch`, and the remove button sits beside the trigger rather than
  inside it — a button nested in a trigger is invalid markup. The trigger is
  wrapped in its own `flex-1 min-w-0` div because a `flex-1` passed to
  `Accordion.Trigger` lands on the inner button, not on the header Radix wraps
  it in; without the wrapper the row shrinks to its text and the remove button
  stops sitting at the right edge. Collapsed content
  unmounts, which is safe only because the drawer's `useForm` leaves
  `shouldUnregister` at its default `false`; turning that on would drop a
  collapsed column's values on save.
- The appearance tab's Footer card edits `footer`, a nested object with `logo`,
  `description`, `copyright` and a `columns` array, through
  `HelpCenterFooterFields`. The two `useFieldArray` levels — columns, and links
  inside a column — are why the tab takes the whole `form` rather than just
  `control`, and why `toFooterInput` rebuilds every level field by field: the
  cached record carries `__typename` at each one and `HelpCenterFooterInput`
  rejects it. Leaving `columns` empty is meaningful — it is what tells the
  published site to keep its built-in Support / Knowledge base / Account
  columns — so the card never seeds defaults on its own; the author asks for
  them with the "Start from the built-in columns" action.
- `/frontline/helpcenter` opens saved and new `frontline:helpcenter` records
  through the shared panel. `RecordPanel.tsx` supplies title, delete
  actions, Detail and Activity; legacy `editId` links become panel paths.
  `HelpCenterDrawer` retains unsaved values in a user/record-scoped in-memory
  form draft through `usePanelFormDraft`, including navigation to Activity,
  another row and Create. Same-record query updates do not reset dirty edits;
  a different record initializes independently. Cancel requires affirmative
  discard for dirty values, and deleted records clear their drafts. Enter in
  single-line settings never saves; `preventImplicitSubmit` is attached to the
  existing General/Header/Footer inputs, while textarea, IME and selector
  handlers retain their behavior. The existing `erxes-ui` colour picker is
  portalled outside the form, using the main knowledge base colour-field API.
  Only the explicit Save button submits.
  All settings and Cancel are disabled during a save. Successful responses
  retain any newer asynchronous edits and their confirmed record identity;
  otherwise they clear the saved draft and close only its still-active form.
  Failures retain input. Because the API replaces the full config, both edit
  and retained-created saves call `loadCreatedValues` before comparing fresh
  settings with the baseline. Only an affirmative conflict confirmation permits
  overwriting newer settings. The submitted values are snapshotted before that
  read, and read failures preserve the draft. Pending mutation
  state begins only after affirmative confirmation, so dismissing the prompt
  leaves editing available.
  Activity renders the public `ActivityLogs` view for the record with loading,
  list and empty states. Its public list currently ignores query errors, which
  therefore show as empty content when no entries are available.
- Category editing lives on the knowledge base categories route
  (`/frontline/knowledgebase/:topicId/categories`), which owns create, edit and
  delete. The help center surface does not duplicate it.
- Help Center upload slots reuse `KbImageUpload` and the configured file-size
  limit. Storage failure reports an error and releases Save; explicit Remove
  invalidates that field's earlier completion before clearing its value.
- Never hide a pane or a field group with the `hidden` **attribute** here: this
  app runs Tailwind v4, whose `display` utilities are declared after preflight's
  `[hidden]` rule and win over it, so `<div className="grid" hidden>` stays
  visible. Toggle the class instead (`enabled ? 'flex flex-col' : 'hidden'`) —
  both the drawer's tab panes and its feature sections do.
- The help center's own types and constants live in `helpcenter/types/index.ts`
  and `helpcenter/constants/index.ts`; the knowledge base keeps its own in
  `knowledgebase/types/index.ts` and `knowledgebase/constants/index.ts`. Neither
  module may re-export from `content_ui` — that pulls another plugin's source
  into this remote and breaks it at runtime.
- The help center table shows the three identifying columns — name, website,
  knowledge base topic — followed by the three ticket routing selects, each
  headed `Ticket channel` / `Ticket pipeline` / `Ticket status` so a row reads
  as one ticket target rather than three unrelated picks. Those three headers
  pass their own `ticket-*-label` keys with inline English fallbacks; the bare
  `channel-label` / `pipeline-label` / `status-label` keys are shared repo-wide
  and live in the gateway locales, outside this plugin, so never rename them to
  suit this table. The two on/off switches (`kbToggle`, `ticketToggle`), the
  knowledge base name (`kbLabel`), the ticket menu label and the description are
  drawer-only; put a new field of that kind in `HelpCenterGeneralTab`, not in a
  column. `kbLabel` still ships in `HELP_CENTER_CONFIG_FIELDS` and is rebuilt by
  `useEditHelpCenter` on every inline write even though no column shows it —
  dropping it would blank the drawer's field on the next save. `erxesAppToken`
  is in the fragment for exactly the same reason: no field or column shows it,
  and a whole-config write that omitted it would clear the site's widget token. The ticket selects cascade: pipeline is disabled until a channel is
  chosen and status until a pipeline is, and `useEditHelpCenter` clears the
  downstream ids when an upstream one changes.
- The client portal reference (`clientPortalId`) and the website (`url`) are
  optional and never typed: both write paths pick a client portal through
  `helpcenter/components/SelectHelpCenterClientPortal.tsx` and store that
  portal's `domain` in `url`. `core-ui` already validates a portal's
  `domain` as a URL, so the field needs no URL validator of its own here — the
  plugin's own API still rejects a non-`http(s)` value as a guard. `url` stays a
  plain string on `HelpCenterConfig`: `ClientPortal` is not a federated entity,
  so this remote cannot store a portal id and resolve the portal through
  `frontline_api`. A stored `url` that matches no portal is shown as-is instead
  of reading blank.
- `InlineTextCell` is controlled (`open` state) rather than using
  `closeOnEnter`, so a cell writes on Enter or on clicking away and never twice
  (`saved` ref). It is now the name cell's only user; a field that must come
  from a fixed set of records gets a select cell instead, as website, knowledge
  base topic and the three ticket ids do.
- `kbToggle` defaults to **on** wherever a help center is read or written, and
  there is now exactly one place that decides it: `toHelpCenterConfigInput`
  returns `EMPTY_HELP_CENTER_FORM` for a new record and `?? true` for an existing
  one, and both the drawer's reset and `useEditHelpCenter` go through it. Change
  the default there, never by adding a second `??` at a call site.
- The `Client portal` select is one component,
  `helpcenter/components/SelectHelpCenterClientPortal.tsx`, rendered by both
  surfaces the same way the topic select is. Field, column header and component
  are all named for the record being picked; the label comes from
  `t('sidebar.client-portal')`, a **`common`-namespace** key that both locales
  already translate, reached through the app's `fallbackNS: ['common']`. The
  old `website` key existed in neither locale, so it served English to everyone
  — prefer an existing translated key over a new one here, because this plugin
  cannot write the gateway's locale files. It reads `getClientPortals` and hands the
  whole chosen portal up — `onValueChange(portal)` — because a pick writes
  **three** fields: `clientPortalId` (the reference the API resolves from),
  `url` (its `domain`, what the published site is matched by) and
  `erxesAppToken` (its `token`, what the site boots with). All three must be
  written together (the drawer through `form.setValue`, the table cell through
  one `editHelpCenter` patch); writing only `url` leaves a config pointing at
  one portal with another's token. The trigger resolves by `clientPortalId` and
  falls back to matching the stored `url` against a portal's domain, so a
  config written before the id existed still shows its portal and gets the id
  backfilled on the next save. The popover's footer opens core's
  `/settings/client-portals` in a **new tab** — a portal is core's record, so
  this plugin only links to where it is created, never writes one, and the
  new tab keeps an unsaved drawer alive. Re-opening the popover refetches the
  options, which is how a portal created in that tab appears here. The footer
  is a plain button outside `Command.List` so `cmdk`'s search cannot filter it
  away, and it is labelled with the already-translated `sidebar.client-portal`
  key plus a plus icon rather than a new English-only string. The picker reads like the CMS picker: trigger and
  option show **the client portal's name**, falling back to the domain for an
  unnamed portal, while the domain stays searchable as the option's `keywords`
  and remains the stored value. The trigger resolves the name by matching the
  stored `url` against the loaded options, so it falls back to the raw domain
  while the options load or when the stored domain no longer belongs to a
  portal. Because the stored value is a domain, `toWebsiteOptions` keeps only
  portals that have one and **collapses portals that share a domain** — two rows
  for one domain would both read as checked. Change the option query and that
  shaping in the one file.
- The `Knowledge base topic` select is one component,
  `helpcenter/components/SelectHelpCenterTopic.tsx`, rendered by both surfaces:
  the table cell passes `variant="table"` plus a cell `scope`, the drawer field
  passes `variant="form"`. It reads `knowledgeBaseTopics` — the one knowledge
  base call a help center surface still makes, because picking which topic the
  site publishes is a knowledge base read, not a setting stored on a topic.
  Change the option query in that one file — never fork a second copy for one of
  the two surfaces.
- The help center drawer is split by responsibility, all under
  `helpcenter/components/help-center-drawer/`: `HelpCenterDrawer.tsx` owns
  the form body and save; `HelpCenterGeneralTab.tsx` and
  `HelpCenterAppearanceTab.tsx` own a tab each; `HelpCenterStyleFields.tsx` the
  reusable `Style*Field` helpers; the knowledge base module's
  `shared/components/TopicEmbedTab.tsx` the Embed tab panel (presentational,
  no query of its own); and `helpcenter/{types,constants}/index.ts` the shapes and
  defaults. Add new fields to the owning tab, never back into the drawer. The tabs take the form **as a
  prop**: `react-hook-form` is not in this remote's shared `coreLibraries`, so
  the copy backing `useFormContext` here is not the one `erxes-ui`'s `Form`
  provider filled and reading the context returns null. Never reach for
  `useFormContext` across an `erxes-ui` provider in this plugin.
- The embed script is **owned by the knowledge base** and only borrowed by the
  help center. `knowledgebase/utils/buildTopicEmbedScript.ts` is the only place
  that builds it, and both surfaces that show it call that builder: the
  topic's `kbsettings` page opens `shared/components/TopicEmbedScriptDialog.tsx`,
  and the help center drawer's **Embed** tab renders
  `shared/components/TopicEmbedTab.tsx` with the config's `kbTopicId`. Both
  therefore show the same snippet for the same topic. Never fork a second
  builder.
  The snippet's `window.erxesSettings.knowledgeBase.topicId` and
  `knowledgeBaseBundle.js` output is a published contract with every site that
  already embedded a topic: change the surface around it, never the generated
  text. It needs no query and no new field — a topic's `_id` is the whole
  input. The bundle it loads is built by `apps/frontline-widgets`
  (`compile:knowledgebase`); the panel's install hint names the optional
  `<div data-erxes-kbase></div>` that embeds the widget inline instead of as a
  corner button.
- Every install snippet (messenger, form, knowledge base) takes its host from
  `REACT_APP_WIDGETS_URL` in `src/modules/utils.ts`: `window.env` first, then
  the build-time value `rspack.config.ts` defines from `.env`, then
  `http://localhost:4200` (the `frontline-widgets` dev server) in development.
  Never fall back to the gateway — it serves none of the bundles.

- Appearance fields are one nested `styles` block on the config, addressed as
  `styles.<name>` through React Hook Form and rendered by the four
  `Style*Field` helpers (colour, image, font, HTML). Fonts pick from
  `HELP_CENTER_FONTS`, storing the CSS stack the site serves rather than a bare
  family name; add a face there rather than to a field. Colours use `erxes-ui`'s
  `ColorPicker` — the palette the rest of the product picks from, whose popover
  already carries a hex field; never a native `<input type="color">` — add a style through those
  rather than hand-rolling a field. A colour field pairs the picker with
  `shared/components/ColorDefaultAction.tsx`, which takes the default it resets to as a prop: the
  style fields read theirs from `defaultStyleColor(name)` and the topic colour
  takes the default of the surface it is edited on, because the help center
  starts a topic colour at `#4f33af` and the topic drawer at `#4F46E5`
  (`EMPTY_TOPIC.color`). Apollo runs with `addTypename: true`, so a
  cached block carries a `__typename` that `HelpCenterConfigStylesInput`
  rejects: `toHelpCenterConfigInput` strips it in `stripStylesTypename`, and
  every write path — drawer reset and inline edit alike — goes through it. Any
  new path that sends `styles` back must go through it too.
- The drawer does not collect `brandId` or `languageCode` — they are absent from
  its fields but present in `IHelpCenterConfigInput`, and
  `toHelpCenterConfigInput` carries them through every save, so a config edited
  here keeps them. The brand filter reads `brandId`, so do not drop it from the
  shape or from `HELP_CENTER_CONFIG_FIELDS`.
- `SelectTriggerTicket`'s `form` variant is `w-fit max-w-64` and takes no
  `className`, and ~15 other ticket forms depend on that width.
  `HelpCenterGeneralTab` needs its channel/pipeline/status pickers full width,
  so it overrides them from its own `Form.Item` wrappers via
  `FULL_WIDTH_SELECT`; widen the pickers there, never in the shared trigger.
- `HelpCenterGeneralTab` composes `SelectPipeline` (root) and
  `SelectStatusTicket.Provider` directly rather than their `FormItem` variants:
  `SelectPipeline.FormItem` is typed to `addTicketSchema` and both watch
  `channelId` / `pipelineId` field names this form does not use, and
  `SelectStatusTicket`'s root saves onto an existing ticket.
- `helpCenterConfigsTotalCount` takes the same `searchValue`/`brandId` the
  list does, so the record count is the server's count under the active filter —
  `useHelpCenters` reports it directly and never falls back to the row count.
  `HELP_CENTERS_PER_PAGE` still has to stay large enough to hold the whole list
  in one page: the query pages with `page`/`perPage`, not a cursor, and the table
  has no load-more affordance.
- A survey's `brandId` is optional and selected on the wizard's General step through
  `SelectBrands.FormItem` (`mode="single"`, `disableCreateOption`), which pins
  which of the channel's messenger integrations the survey's answers are filed
  under. Inline brand creation stays disabled there: a brand invented in this
  form has no messenger integration in the channel, and `frontline_api` rejects
  it. The selector lists every brand in the org, so a wrong pick surfaces as the
  mutation's error toast rather than as a filtered-out option.
- A survey is always created with a channel. The wizard runs under two route
  families — `frontline/surveys/create` and
  `frontline/settings/channels/:id/surveys/*` — and tells them apart by the `id`
  route param through `useSurveySetupChannel`, never by a flag. Under settings
  the channel is the `:id` param; on `frontline/surveys/create` it is the
  General step's channel select, required by `SURVEY_GENERAL_CREATE_SCHEMA`.
  `useSurveyMutate`, `SurveyMutateLayout`'s cancel and
  `SurveyOptionTicketConfig`'s pipeline select all read the channel and the
  return path from that hook. Changing that channel select clears every
  option's `ticketPipelineId` and `ticketStatusId` in `surveySetupContentAtom`,
  because pipelines belong to a channel and the API does not check that a
  survey's pipeline matches its channel. Editing, archiving, and removing a
  survey still live only under a channel's settings page.
- The wizard keeps one step's values per Jotai `atomWithStorage` atom
  (`surveySetupGeneralAtom`, `surveySetupContentAtom`, `surveySetupConfirmationAtom`),
  synced by the shared `FormValueEffectComponent`, exactly as the form builder
  does. `SurveyCreate` resets them when the previous visit left an edited survey
  behind; `SurveyEdit` seeds them once per survey id, so a background
  `cache-and-network` refetch cannot discard in-progress edits.
- An option's `ticketCreated` / `ticketId` are server-owned. The wizard reads
  them to show state but never sends them back; `surveySetupValuesAtom` submits
  only the config fields, and it nulls every ticket field when
  `ticketCreationEnabled` is off so a disabled option cannot carry stale config.
- `SurveyOptionTicketConfig` reuses `SelectPipeline` (scoped to the route's
  `channelId`) and `useGetAccessibleTicketStatuses`; changing the pipeline
  clears the chosen status, because statuses belong to one pipeline.
- `useSurveyMutate` sends only `title`, `brandId`, `channelId`, `durationHours`
  and `steps`. The API mirrors step 1 onto the survey's legacy
  `question`/`options`/`allowMultiselect`, so the UI never sends them.
- Survey results are read per step: `SurveyStepResults` renders
  `results.steps[].options` with each step's own percentages, and both the
  results dialog and the results board go through it. `results.options` is the
  flat cross-step list and is not selected by any document here.
- The inbox `withSurvey` filter lives in `INBOX_CONVERSATION_QUERY_KEYS` and
  `INBOX_TARGET_KEYS`, so selecting the channel `Surveys` row clears
  `integrationType`/`integrationId` the same way an integration row does.
  `ChannelSurveyNavItem` counts through its own light
  `frontlineChannelSurveyConversationCount` query — never `useConversations`,
  which owns inbox state and subscriptions.
- `SendSurveyDialog` lists only the conversation channel's active surveys
  through `integration.channelId`, which `IntegrationInline` must keep
  selecting; without it every channel's surveys appear and
  `surveySendToConversation` rejects them as "another channel".
- `useSurveyResultsList` reads the `surveyResultsList` document because
  `Survey.results` runs two aggregations per survey; the management list
  (`useSurveyList`) must not select it.
- Survey types derive from the generated documents: `ISurvey` is
  `SurveyFieldsFragment` (spread by name in the list, results list and
  detail), `ISurveyDetail` is `surveyDetail`, `ISurveyWithResults` a
  `surveyResultsList` row, and `ISurveyStep` / `ISurveyOption` /
  `ISurveyStepResult` index into them. `ISurveyAttachment` is the form and
  `AttachmentInput` shape; stored step attachments enter the form through
  `toContentAttachments`. `surveyTotalCount.byStatus` stays `JSON` because no
  surface reads it.
- The composer shows two different controls by integration kind:
  `PollComposer` (ad-hoc, provider-native) for `discord-messenger` and
  `telegram-messenger`, and
  `SendSurveyDialog` (saved survey) for `messenger`. Neither is a fallback for
  the other.
- Discord polls and erxes surveys are separate all the way down. Discord writes
  `extraData.poll` and renders through `MessagePoll`; a survey writes
  `extraData.survey` and renders through `MessageSurvey`. `MessageItem` reads
  both and may show either. Never merge the two renderers again — the split is
  what lets a survey carry steps while a Discord poll keeps its numeric answer
  ids.
- `MessageSurvey` reads `survey.steps` when present and otherwise synthesises a
  single step from the snapshot's top-level `question`/`answers`, which is what
  every message sent before multi-step surveys carries. It labels steps only
  when there is more than one.
- The inbox navigation is a single-selection tree over three query params that
  intersect on the server: `channelId`, `integrationId`, and `integrationType`.
  Every selector writes all three through `INBOX_TARGET_KEYS`, clearing the ones
  it does not own — a channel row clears `integrationId` and `integrationType`, a
  Discord row clears `channelId` and `integrationType`. Setting one without
  clearing the others strands a filter and empties the list. `ConversationFilterBar`
  carries a chip for all three, so whatever is selected stays visible and
  removable.
- The per-kind figure beside an integration row comes from
  `integrationsGetUsedTypesByChannel`, which already returns
  `unreadConversationCount` scoped to the channel and to the caller. Read it from
  that query rather than recomputing it through `conversationCounts`, so a row
  and its channel row count the same thing and the sidebar does not pay for a
  second request per expanded channel. `useAwaitingCountsByIntegrationType`
  exists only for the awaiting-reply dot, which that query does not carry.
- `useConversations` is mounted more than once (the inbox list, the navigation
  count badge, the relation widget). Only the instance that passes no options
  owns the shared inbox state: it alone registers `refetchConversationsAtom`,
  consumes `refetchNewMessagesState`, raises `newMessagesCountState`, and plays
  the notification sound. A secondary consumer that took these over would
  refetch the wrong query after a mutation and multiply the badge and the sound
  by the number of mounted consumers.
- The live subscription in `useConversations` must not be keyed on Apollo's
  `subscribeToMore` identity — it is a new function each render, so the effect
  would tear the websocket subscription down and back up continuously and drop
  the events landing in the gap. Key it on the viewer and the serialized query
  variables, and reach `subscribeToMore` through a ref.
- Passing `options` to `useConversations` overrides the query variables
  wholesale; it no longer discards the rest of the Apollo options. Callers that
  want the sidebar filters applied must not pass `variables` at all.
- Both inbox nav groups render channels through `ChannelNavItem`, so `Me` and
  `Team inbox` stay structurally identical: the row itself selects the whole
  channel (`channelId` set, `integrationType` cleared) and the chevron (the same
  `IconChevronRight` the host sidebar uses for expandable rows) expands the
  integration types inside it, each of which narrows the same channel by source.
  A `NavigationMenuGroup` header is itself a collapse control, so a group that
  holds exactly one channel renders that channel with `collapsible={false}`:
  the personal row therefore has no chevron of its own, since a second one there
  would collapse the very rows the group header already collapses. Do not turn a
  group header into a selection control to work around this.
- The personal channel row is labelled `personal-channel` ("Personal channel"),
  the same word the settings breadcrumb uses. `inbox` and `my-inbox` are already
  taken in the same sidebar — by the frontline `Inbox` entry and by core's
  notification inbox in Favorites — so neither may label this row.
- A subscription payload the gateway could not resolve arrives as a null field, so
  `useConversations` treats a null `conversationClientMessageInserted` as "a message
  landed, ask the server" — it refetches the list and never reads the message. Any
  new `subscribeToMore` over a gateway-merged subscription reads its field the same
  optional way.
- A mail body is never rendered into the page. It goes through `DOMPurify`, then
  into an iframe `srcDoc` whose CSP is `default-src 'none'; style-src
'unsafe-inline'` with `img-src` narrowed to `data:` plus the origins of that
  message's own stored attachments. Remote images are stripped of their `src`
  until the reader presses "Show images", which widens `img-src` to `https:`.
  The sandbox stays script-free — `allow-same-origin allow-popups
allow-popups-to-escape-sandbox` only — and every link is rewritten to
  `target="_blank" rel="noopener noreferrer"`, so adding `allow-scripts` or
  rendering the body with `dangerouslySetInnerHTML` would undo the whole guard.
- The mail UI reports the delivery outcome the server returned. `mailSendMail`
  resolving is not success: the toast and the per-message badge read
  `deliveryStatus`, and a `failed` message shows its error plus a resend action
  wired to `mailMessageRetry`. Never restore an unconditional "email sent"
  message.
- A draft body is seeded into its editor through `DOMPurify.sanitize` and shown
  read-only through `EmailBody`, never through raw `innerHTML`. Drafts are one per
  inbound mail; the UI lists them all and never assumes a single draft per
  conversation. `mailDraftApprove` resolving is not success either — its toast
  reads the returned `deliveryStatus` through `useDeliveryToast`.
- An inbound message whose `senderMismatch` is set renders an unverified-sender
  warning above its body. The server decides that flag from the SMTP envelope;
  the UI never re-derives it from the visible addresses.
- Every Call Pro surface is gated on `useCallProConfig().enabled`, which reads
  the backend's `CALLPRO_ENABLED`. The frontend has no env var of its own for
  this — never add a `REACT_APP_*` flag, since injecting one means editing
  `core-ui`'s rspack config, outside this plugin.
- A Call Pro conversation with several candidate customers must never be
  auto-attributed in the UI. `CallProCustomerSelect` is the only path to
  `customerId`, and the unattached picker renders exactly when
  `!customerId && callProPotentialCustomerIds.length > 1`; once a customer is
  attached the same component reappears as the confirm/switch list built from
  `callProCustomersByPhone`, and only when that returns more than one match.
  That query selects the core `Customer` inline fields, and
  `useCallProCustomersByPhone` drops rows without an `_id` and maps null
  fields to `undefined` so the rows are `ICustomer`s.
- Call and Call Pro reuse their existing add/edit form bodies inside
  `IntegrationRecordForm`. Their form layout is `PanelFormLayout` from
  `ui-modules`, with fields composed through `PanelFormRow`, matching the
  Operation panel forms. Provider setup wizards retain their existing steps
  and controls; panel navigation only replaces their sheet entry points.
- The Call Pro recording player sets `src` on `<audio>` directly with no MIME
  `type`. The PBX serves ogg/mp3/wav depending on the account, and a wrong
  `<source type>` makes the browser skip the file silently.
- Messenger `onlineHours` is persisted per concrete `Weekday` only. The
  `everyday` / `weekday` / `weekend` keys of `ScheduleDay` live in the same form
  record but are UI quick-selectors derived from the individual days, so they
  must never reach the save payload and are dropped when loading an existing
  integration. Build the payload by iterating `Object.values(Weekday)` in
  `EMStateValues.ts`, not by iterating the record's own keys.
- `TicketBasicFields` and `TicketPropertyFields` are one visual list on the
  configuration sheet: a `Label` section heading over `flex flex-col divide-y`
  rows of `py-2.5 first:pt-0 last:pb-0`, each row ending in a `flex-none`
  `Switch`, with the row's inputs below it carrying `sr-only` labels and
  placeholder text. Keep both in that shape; do not reintroduce `InfoCard`/`Card`
  wrappers around one of them.
- A ticket property is edited in place, under the row that toggles it —
  `SelectedPropertyFieldRow` renders the `propertyFields.<index>` inputs, and an
  unselected property renders as the plain `PropertyFieldRow`. The sheet is
  narrow, so never add a second section that repeats the selected properties,
  and never give a property both a switch and a separate delete control.
- The property accordion runs one `DndContext` over two `SortableContext`
  levels, so drag ids are prefixed `group:` and `field:` to say which level they
  belong to. Only **selected** properties are sortable — an unselected one has
  no array position to persist — and a drop outside the dragged row's own group
  is ignored, because a property belongs to the group its core field defines.
  Never move a row between groups or write `groupId` from a drag.
- `flatten` in `TicketPropertyFields` rebuilds the whole field array from the
  group and field order. It must append every value whose group or field
  definition is not loaded, otherwise a property from a group the picker cannot
  currently show is silently dropped from the configuration on the next drag.
- The theme's semantic colour tokens are `--success`, `--warning`, `--info`, and
  `--destructive` (each also exposed to Tailwind as `bg-success`,
  `text-destructive`, …). `--pos`, `--neg`, and `--warn` are **not defined
  anywhere** — call report code still references them in places, and those rules
  silently resolve to nothing, which is why some badges render untinted. Never
  add a new use; the fix is the real token, not a new variable in `core-ui`
  (out of plugin scope).
- Call report tables compose `ReportTable`, never `erxes-ui`'s `Table`
  directly. `Table` is tuned for the record grids — `table-fixed` columns and
  `p-0` cells against `px-2` heads — which in a seven-column report gives the
  label column the same width as a two-digit count and misaligns every header
  from its values. `ReportTable` re-establishes `table-auto`, symmetric padding,
  and a horizontal scroll container; fix density there, not per table, and never
  by editing `erxes-ui` (out of plugin scope, and the record grids depend on
  those defaults).
- The call report is scoped by **integration**, not by queue. `CallReportsPage`
  gates every tab on `integrationId`, defaults `queueId` to the synthetic
  `ALL_QUEUES` (`'all'`) option it prepends to `queueOptions`, and each report
  hook skips on `!integrationId` while sending `queueId` only when it is a real
  queue. Never restore the "select the first queue and gate on it" behaviour: a
  deployment that moves its traffic off queues (to an IVR, say) then renders an
  entirely empty report even though every other tab has data.
- The call report's date chip has exactly one custom entry, and it is the
  plugin's own `DateTimeRangeDialog` — the shared `Filter.DialogDateView` is
  deliberately not mounted here, because its Day tab duplicated the same
  from–to calendar while silently rounding away the time. Its month, quarter,
  half-year, and year tabs are covered by the presets (`this-quarter` and
  `last-quarter` included); values already stored in those formats still parse.
- The call report's date filter can carry a time window, written as
  `custom-time:<fromISO>,<toISO>` by `DateTimeRangeDialog` and read by
  `parseCustomTimeRange` in `report/utils/dateFilters.ts` **before** the value
  reaches `erxes-ui`'s `parseDateRangeFromString`. That shared parser forces
  `startOfDay`/`endOfDay` on any `<from>,<to>` value, so a time written into
  the plain comma format the shared date dialog owns is silently rounded to
  whole days. Keep the two formats separate; the backend needs no change
  because `startDate`/`endDate` already travel as full ISO timestamps.
- `callGetQueueStats` can return the sentinel queue `__no_queue__` for calls
  that never entered a queue. `NO_QUEUE` in `report/call/utils.ts` mirrors that
  string in `frontline_api`; `QueuesSection` renders it as a labelled card
  instead of a raw id. The queue cards are meant to add up to the KPI Total
  Calls for the same filters — never filter them down to `queueOptions`, which
  lists only the queues configured on the integration.
- `callKpiScorecard.serviceLevel` and `averageSpeed` are nullable `Float`s.
  Render them with `fmtPctOrDash` / `fmtDurOrDash` so an absent measurement
  shows `—`; `fmtPct` / `fmtDur` coerce null to `0` and report a fabricated
  metric. Both currently arrive as numbers from the CDR pipelines, so the dash
  is a fallback, not the common case.
- The call report's `SLA` tab reads `callSlaReport`, never
  `callKpiScorecard.serviceLevel`: the tab measures answered ÷ offered with no
  answer-time threshold, so its number is expected to differ from the KPI
  card. A missed call that we called back and the customer answered inside
  the callback window counts as answered. Its settings are an agent select
  (options come from `callSlaReport.agents`, which is never narrowed by the
  selection) and the callback window, component state in `SlaSection`
  defaulting to 60 min (`DEFAULT_CALLBACK_WINDOW_MINUTES`) with options Off,
  15, 30, 60, 120, 240 and 1440 minutes. There is no target level and no
  short-abandon selector: the 5 s short-abandon rule is fixed in the API and
  echoed back as `shortAbandonSeconds`, and the service level is coloured with
  the shared `rateColorVar` thresholds. **Export Excel** re-reads
  `callSlaReport` lazily with `breachLimit` 5000 (`SLA_EXPORT_BREACH_LIMIT`,
  refused with a toast when `breachCount` is larger) and `slaExcel.ts` writes
  Summary, Daily, Missed reasons, Queues and Breaches sheets. The "Why calls
  were missed" card (`SlaMissedReasons`) renders `missedReasons` as bars and
  `missedByHour` as a stacked hourly bar chart; reason labels, hints and
  colours live in `MISSED_REASON_META` and must stay in step with
  `MISSED_REASONS` in `frontline_api`. The tab ignores the direction chip
  because SLA is inbound-only.
- Call report charts are recharts **bar** charts: `VolumeChart` groups
  inbound / outbound / answered / no-answer bars per PBX day,
  `CarrierBarChart` is a horizontal bar per carrier labelled with its share,
  and `SlaTrendChart` draws one bar per day coloured by `rateColorVar`. The
  heatmap stays a cell grid, not a chart.
- The tab row, KPI row and tab content share one width container
  (`CONTENT_WIDTH` in `CallReportsPage`, `max-w-[1440px] px-6`) so their left
  and right edges line up; keep new blocks inside it.
- The overview charts read `noAnswer` from `callVolumeSeries` and `callHeatmap`
  — every call in the bucket no human answered, both directions. It is not
  `abandoned` (inbound only) and not `total - answered` computed in the UI; ask
  the API for it so the chart and the Call history outcome counts agree.
- The heatmap's Excel export reads `callHeatmapDaily` lazily on click (never
  with the chart), because that query re-reads the range's CDRs. `heatmapExcel`
  lays the sheet out as date rows × hour columns with row/column totals and the
  peak hour of each row filled green, and keys the API's PBX-midnight `day`
  through `pbxDayKey` — the `+08:00` offset mirrors `PBX_OFFSET_MS` in
  `frontline_api`'s call report service, so an operator in another timezone
  still sees each call on its PBX date. Change both together.
- `HeatmapChart` colours a cell from the selected metric's own maximum, with the
  hue per metric in `METRIC_HUE` — `var(--heatmap-hue)` for total calls, and
  literal green / red hues for answered and no answer. `core-ui` defines only
  the one hue variable, so a new metric hue stays a constant in this component
  (adding a variable to `core-ui` is out of plugin scope).
- `detectCarrier` mirrors `carrierExpression` in `frontline_api`'s call report
  service, which is what actually labels the report data — the UI helper only
  covers phone numbers the plugin classifies itself. Change both together.
- "Can move" applies at **both ends** of a status change, matching
  `frontline_api`: the status the ticket leaves and the one it lands in must
  each accept the user. `canMoveTicketToStatus` in `useTicketPermissions` is the
  single implementation and is called once per end — the board checks the card's
  own column and then the column being dropped on, `useTicketPermissions({
status })` returns the leaving side as `canMoveTicket` (what disables the
  status field in ticket detail), and `SelectStatusTicket` disables the options a
  user may not move into when the surface passes `restrictToMovable` (moves only
  — never on filter or create surfaces, where no ticket is being moved). An empty
  `canMoveMemberIds` means "everyone". `useTicketPermissions({ pipeline })`
  without a `status` returns permissive defaults, so its `canMoveTicket` must
  never stand in for a real per-status check.
- Ticket record panels and the legacy detail use `useTicketDetailPermissions`
  with the ticket's assignee, pipeline and status. Editing and moving stay
  disabled while that permission context loads or fails. `TicketAttachments`
  mounts the uploader only when editing is allowed; otherwise it reuses the
  inbox's readonly attachment renderer, the ticket's unverified-media cover,
  and Frontline's validated Cloudflare Stream player helper. Readonly attachments remain
  downloadable and playable after an explicit media reveal, without upload or
  removal controls.
- `useUpdateTicketStatus` hands Apollo its own `onError`, so its promise
  **resolves** on a refused write instead of rejecting — a `try`/`catch` around
  it never fires. Every caller decides success from `result?.data`
  (`StatusPermissionControl` commits the member selection only then,
  `StatusGroup` checks `result.value?.data` per reorder write). Committing local
  state unconditionally is what once made "Can move" look configured while the
  server stored nothing.
- The board keeps its own optimistic copy of the cards
  (`fetchedTicketsState` + `ticketCountByBoardAtom`), and nothing else restores
  it. Every optimistic move must pass an `onError` that puts the card and both
  counts back, otherwise a rejected move stays on screen until a reload.
- Channel scope is presentation-only here; the server is the authority. Never
  infer privacy from the UI, and never offer a members/invite affordance on a
  channel whose `scope` is `personal`.
- A missing `scope` means `team`. Use `channelScopeOf` rather than reading
  `channel.scope` directly.
- The per-channel integration-type and per-channel count queries are fetched
  lazily (`skip` while the channel row is collapsed) so a long channel list
  costs one request, not one per channel. Keep it that way when adding rows to
  the tree — each `only: "byIntegrationTypes"` read fans out to one Elasticsearch
  count per integration kind on the server.
- Channel-level unread counts ride along on `GetMyChannels` itself, and member
  avatars come from a single batched `GetChannelMembers`. Never move either into
  the per-channel row.
- `NavigationMenuGroup` renders its `actions` slot inside the group's own
  collapsible trigger, so every interactive control there must go through
  `NavigationGroupActions` — without it, clicking the control also folds the
  group.
- That same slot stays hidden until the header is hovered. Anything that must
  remain on screen there (the unread summary) needs its own `visible` class,
  because `visibility` inherits.
- Anything that creates, removes, or archives an integration must refetch
  `IntegrationsGetUsedTypes` and `IntegrationsGetUsedTypesByChannel`, or the
  sidebar keeps listing a type that no longer exists.
- The team channel workspace (`ChannelWorkspaceLayout`) redirects a channel
  whose `scope` is `personal` into the personal tree — integration routes to
  `/personal-channel/details/:id/:integrationType`, everything else to
  `/personal-channel` — so a personal channel never shows Members or the other
  team sections. `GetChannel` selects `scope` for this. Workspace rails share
  `ChannelWorkspaceNav`, configured by a section list
  (`CHANNEL_SECTIONS` / `PERSONAL_CHANNEL_SECTIONS`) and
  `getChannelWorkspacePaths` / `getPersonalChannelWorkspacePaths`.
  `IntegrationRecordPanel` falls back to either integration route pattern.
- Never expose a scope picker or a "create personal channel" action. Personal
  channels are provisioned lazily by the API when `GetPersonalChannel` is read
  or an integration is created without a channel; the UI only ever reads one.
- `IntegrationList` renders the whole `INTEGRATIONS` catalogue on every channel.
  Personal and team channels accept the same kinds, so do not add a per-scope
  filter to it.
- Any mutation that changes channel membership or channel lists must refetch or
  update `GetMyChannels`, otherwise the sidebar goes stale.
- Under a comment trigger, only a message action that is **not** behind an
  optional connect may hold exactly one message; a private reply does not open
  the messaging window. A button click does, so every action downstream of an
  optional connect gets the normal five. `getMaxMessagesForAction` decides this
  from `trigger`, `currentAction.id` and `previousActions`, and the result is
  enforced in both `ReplyMessageProvider.addMessage` and the
  `MessageSequenceHeader` add buttons — keep the two in sync.
- `nextActionId` is not a customer response, so chaining message actions with it
  under a comment trigger keeps the one-message limit. Only
  `config.optionalConnects` lifts it.
- The trigger and the connected ancestor actions reach the action form through
  the `trigger` and `previousActions` props on `AutomationActionFormProps`; do
  not re-derive the automation graph inside the plugin.
- Remote entries must switch on the node type via `splitAutomationNodeType` and
  return `null` for unknown content types.
- A post carries images or a link preview, never both; only files whose storage
  key matches the readable-key pattern may be attached, because any other key
  cannot be read back for publishing.
- File pickers use the shared `Dropzone`/`DropzoneEmptyState`/`DropzoneContent`
  composition with `useErxesUpload`; uploaded files render through
  `Attachments.Root` and its `Preview`/`Files` parts. Do not hand-roll a drop
  area or an attachment tile.
- The message input ignores drops while a dialog is open, so a composer dialog
  keeps its own dropzone (`isDialogOpen` in `MessageInput.tsx`).
- Ticket List report columns live in
  `report/components/ticket-charts/TicketListColumns.tsx`. Only the columns in
  `TICKET_LIST_DEFAULT_COLUMNS` start visible; `TicketListColumnDefaults` hides
  every other column the first time it appears (no stored visibility key) and
  keeps the `more` column last, because the shared provider appends newly
  arrived column ids — property fields load asynchronously — after it. The
  action column id must stay `more` so the selector never lists it, which would
  let a user hide the selector itself. Property cells read
  `propertiesData[field._id]` and resolve option labels; they never mutate.
- Ticket List export columns are built by `useTicketExportColumns` from the
  `{id, header}` list `TicketListColumnDefaults` reports upward. Each non-
  property column id needs an entry in `TICKET_EXPORT_VALUES` reading the
  `reportTicketExport` row, or it is silently left out of the file; property
  columns reuse `toPropertyText` so the sheet matches the cell text.
- The ticket KPI row derives its total by summing **every** row
  `reportTicketPriority` returns, including the `priority: 0` one, so it shows
  the real ticket count. Only rows with `priority > 0` become cards — the
  untriaged figure goes in the total card's subtitle, which keeps the row at
  five cards and inside `xl:grid-cols-5`. Never sum only the rendered cards; that
  is what made "Total Tickets" disagree with its own percentages.
- Ticket Status Summary rows are pipeline statuses, not the six built-in
  categories: `name` is the status as the settings screen shows it, `group` is
  the category it sits under, and `color` is the category's, so the colour
  coding survives. A row with no `group` is a fallback for tickets whose status
  was deleted. Never assume six rows, and never assume a non-empty list.
- The report state filter defaults to `active`, matching the API. `all` is a
  real value meaning "include archived and deleted", not the absence of a
  filter — so `hasFilters` ignores `active` rather than treating any value as a
  filter, and Clear resets to `active`, not to an empty string.
- `state` (menu label "State") and `statusIds` (menu label "Status") are two
  unrelated ticket filters that sit next to each other in the same menu:
  `state` (`getReportStateFilterAtom`) is the active/archived/deleted
  lifecycle flag; `statusIds` (`getReportTicketStatusFilterAtom`, multi-select)
  is a set of real pipeline `Status._id` values from Settings → Channels →
  Pipelines → Ticket statuses, fetched per-pipeline via
  `useGetAccessibleTicketStatuses`. Never conflate the two atoms or their
  query variables — the backend also keeps a separate, frontend-unused
  single-value `status: String` field on `TicketReportFilter`, so never wire
  `statusIds` through that field either. Ticket statuses are pipeline-scoped
  (`getAccessibleTicketStatuses(pipelineId: String!)` takes exactly one), so
  — matching `PipelineFilterView`'s existing `channelIds[0]` convention —
  `TicketStatusFilterView` reads only the first selected pipeline and shows
  "Pipeline not selected" until at least one is picked; it does not attempt
  to merge statuses across multiple selected pipelines.
- A report card must take its identity from the `cardId` prop, never from its
  translated `title`. Deriving the id from the title made filter atoms, the
  filter popover's session key, and the drag-and-drop id change with the
  interface language; `cardId` is stable and is also the saved chart's `_id`.
- A card that renders a saved chart must not query before
  `useRestoreTicketChartFilters` reports back — it holds the query with `skip`
  and shows its skeleton, otherwise the card flashes unfiltered data before the
  saved filters land.
- The report boards (overview, ticket, Facebook, call center) are picked from
  the `ToggleGroup` header tabs in `ReportIndexPage`; there is no context-
  column navigation for `/frontline/reports*`. The boards' paths, labels,
  icons and path matching live in
  `src/modules/report/constants/reportSections.ts` — add a board there, not
  in the page. The Facebook board lives at `/frontline/reports/facebook`.
  `ReportsView` also still renders it for `?reportModule=facebook`; keep
  both, because the query-param path is what the `REPORT_MODULES` entry uses.
  The KPI row reads the header's `OVERVIEW_KPI_DATE_FILTER_ID` date atom,
  exactly like the conversation board, so the header filter keeps driving it.
- **`REPORT_MODULES` is not a visible menu.** `ChooseReportModule` renders it,
  but its only consumer `ReportNavigations` is imported nowhere; the report
  boards are the `ReportIndexPage` header tabs. Adding an entry to
  `REPORT_MODULES` therefore ships no clickable surface — a new report board
  needs a `reportSections.ts` entry and a `reportContent` branch in
  `ReportIndexPage`.
- The posts card's "On Meta" column shows `—` until a sync has run, and the
  signed difference next to Meta's count is `meta − (comments + replies)` — a
  positive number means Meta has comments erxes never received, which is the
  gap the card exists to surface. Never hide it behind a zero default.
- The posts card pages on the **server**, so its query re-runs on every page
  step. `useFacebookPosts` falls back to Apollo's `previousData` and the card
  only shows its skeleton when nothing has loaded yet — gating the skeleton on
  `loading` alone unmounts the header, filters, and Sync button on every Next
  click, which reads as the whole card reloading. The other Facebook cards page
  client-side through `useChartPagination` and never refetch.
- `FacebookReportFilter` takes `showSearch`, and only the posts card passes it:
  search matches post text, so offering it on the activity or bot cards would
  show a control that silently does nothing. It follows the shared filter's
  string pattern: an `inDialog` `Filter.Item` opening a `Dialog.Content` with a
  title, `Input`, and Cancel/Apply footer, mirroring `Filter.DialogStringView`
  but controlled by the card's atom instead of query state. Applying is
  explicit, never debounced live, because the posts query pages on the server.
- A `Filter` may mount only **one** `Filter.Dialog`: it binds to the shared
  `openDialogState(id)`, so two siblings both open at once. The Facebook filter
  therefore renders its own single dialog holding the date and search views
  instead of reusing `ReportDateFilterView`, which brings its own.
- Facebook cards filter on page and date only. Their page list comes from
  `reportFacebookPages` (pages the plugin already stores), never from a Graph
  API call — this board reads no Facebook Insights and no automation-execution
  data, and a card must not start doing so on its own.
- Exposed modules stay lazy-loaded and wrapped in `Suspense`.
- Routed pages use `h-full`, never `h-dvh`/`h-screen`.
- New user-visible strings go through `useTranslation('frontline')` with keys
  added to both `en` and `mn` gateway-owned locale files; that is a
  repository-level change and must be requested explicitly.
- Translated modules scope their keys with a `keyPrefix` matching the module
  (`modules.integrations`, `modules.helpcenter`, `widgets.automations-mail`, …)
  and call `t('key')` without inline English defaults; every key used under a
  prefix must exist in both `en` and `mn` under the same path.
- `useFormValidationErrorHandler` (ui-modules) builds an English toast title and
  description, so a translated automation form raises its own validation toast
  from `handleSubmit`'s error callback with `t()` keys instead (see the inbox
  triggers and `CreateTicketActionConfigForm`).
- Ticket tag selectors must go through `SelectTagsTicket`
  (`src/modules/ticket/components/ticket-selects/SelectTagsTicket.tsx`), never
  `TagsSelect.SelectedList` directly — the shared component chains every
  selected tag as a badge with no cap, which is the long-list look the ticket
  UI intentionally avoids in favor of a "Tag +N" count trigger, matching how
  Sales' `DealTagsChip` calls `TagsSelect.Trigger` with `showSelectedTagsOutside={false}`.
- Ticket channel, pipeline and status command items carry
  `keywords={[name]}`: their `value` is the record id, and `cmdk` searches only
  `value` and `keywords`.
- Inline create forms submit through `SelectCreateContainer`, which stops the
  `submit` event: the popover is portaled, but React still bubbles it to a form
  that renders the select. Each form must wait for the select's list to refetch
  before selecting the new id — `useChannelAdd` refetches no list the select
  reads, so the channel form calls the provider's `refetch` itself. The create
  mutations' results are nullable in the schema, so each form selects the new
  id only when the result is present.
- `TicketDetailActions` reads `ticket` from the cache, which changes only once
  a mutation settles; every action runs through its `pending` guard so a
  second pick cannot resend the same stale toggle or remove twice.
- Each inline-create select gates the create option on its list query's
  `error` as well as `loading`: a failed query leaves an empty list that would
  otherwise invite a duplicate of an existing record. `useGetPipelines`
  returns `error` for this.
- The ticket index favorite control uses selected channel and pipeline query
  loading states for its skeleton. Missing records after those queries settle
  are not loading states; they must leave a valid tickets-only breadcrumb.

- The topic settings route is `kbsettings`, never `settings`: core-ui's
  `useIsSettings` matches any path containing `/settings` and would swap the
  host's second navigation column for the workspace settings menu (the CMS
  names its own route `cmssettings` for the same reason).
- The knowledge base is route-driven, not query-param driven: the index lives
  at `/frontline/knowledgebase` and every per-topic surface at
  `/frontline/knowledgebase/:topicId/{articles,categories,kbsettings}`. The
  sidebar and breadcrumbs build their links from `KNOWLEDGE_BASE_PATH`; never
  reintroduce a `?topicId=` selection. A sidebar category links to its topic's
  `articles` route with the existing `categoryId` filter param, so the sidebar
  and the filter bar chip always show the same selection. `categoryId` and
  `status` remain filters. `createTopic=true` is consumed by
  `KnowledgeBaseNavigations`;
  `KnowledgeBaseDetailLink` replaces legacy `editId` with a panel URL.
- `FrontlineSubGroups` renders `sidebar/components/KnowledgeBaseNavigations`
  for every `/frontline/knowledgebase` route (including article pages), like
  `TicketNavigations` on Tickets; `KnowledgeBaseLayout` is only a
  `PageContainer` with header and has no sidebar of its own. There is no
  topics card grid or topics table. The index redirects to the first topic's `articles` route,
  carrying the query string so `?createTopic=true` from the Frontline
  navigation still opens the topic record panel; with no topics it shows
  `TopicsEmptyState`.
- The sidebar reads its selection from the route through
  `useKnowledgeBaseRoute` and its expanded topic from
  `kbSidebarOpenTopicIdAtom`. The tree is an accordion: at most one topic is
  open, opening a topic closes the one before it, and closing a topic only
  clears the atom when that topic is the open one. Arriving on a topic's
  route opens it, and the open topic survives moving between that topic's
  pages. It queries `TOPICS` (with nested
  categories) without the search/brand filters — the articles search box must
  never filter the tree. Article, category and topic writes all refetch
  `TOPICS`, so tree titles and per-category article counts stay live.
- The tree is a `NavigationMenuGroup` titled "Knowledge Base" (key
  `knowledge-base`) whose hover action, wrapped in `NavigationGroupActions`, is
  a ghost `+` (`kb-new-topic`). It has no panel, resize handle or stored
  width; the main Frontline sidebar owns layout and collapse.
  The `+` opens a topic draft
  using `openNewRecord`; category creation and editing use the corresponding
  record panel, reusing `TopicDrawer` and `CategoryDrawer` as form bodies. A topic
  row has one `...` button, shown on hover, that opens a dropdown through
  `KbSidebarRowActions` (new category, manage categories, settings — a topic
  is deleted only from its `kbsettings` danger zone). A category row has no
  dropdown: `CategoryRowActions` shows two inline icon buttons on hover or
  focus — pencil (edit, opens the category record panel) and trash (delete, confirms
  first, turns destructive on hover) — `size-5` with `size-3.5` icons and a
  `title`. A topic row
  uses the default `Sidebar.MenuButton` size (`h-7`) with the title only — no
  chevron and no topic icon (a deliberate exception to the expandable-row
  chevron rule above, asked for by the product owner), and there is no "All
  articles" child — the topic
  row is that link. Opening and closing copies core-ui's
  `NavigationDisclosure` (settings sidebar) through the plugin's own
  `sidebar/components/KbDisclosure`: a `grid-rows-[0fr]`/`[1fr]` transition
  (250ms, `cubic-bezier(0.22,1,0.36,1)`) with an opacity fade, children
  mounted on first open and kept mounted afterwards. The topic row is a plain
  `Sidebar.MenuButton` with `aria-expanded`/`aria-controls`, not a Radix
  `Collapsible` — `Collapsible.Content` unmounts on close and cannot run that
  transition. Clicking a topic that is not
  showing its full article list (another topic, or the current one while a
  category or `categories`/`kbsettings` is open) opens it — closing the
  previous one — and navigates to `/:topicId/articles` in a transition whose
  `isPending` already counts as active, so the row reacts on click.
  Clicking the topic while its full list is showing only toggles it. The
  current topic row is `isActive`, and erxes-ui's `Sidebar.MenuButton` turns
  an active row that holds a `Sidebar.Sub` into the grey group highlight
  (`bg-foreground/5`) — so an open current topic is grey and the selected
  category inside it is the purple pill. Never recolour the topic row from
  the plugin; that shared group rule owns it. Hovering
  or focusing a non-current topic row prefetches that topic's
  `ARTICLES`, `CATEGORIES` and `TOPIC_DETAIL` through `usePrefetchTopic`, so
  its articles usually open from the Apollo cache. The prefetch builds its
  variables with the same `articlesQueryVariables` /
  `categoriesQueryVariables` the page hooks use — change those builders,
  never hand-copy the variables, or the prefetch stops hitting the cache.
  Topic and category rows are `rounded-sm` and press with
  `active:bg-primary/10`. Categories render as a real tree: `groupCategoriesByParent` (sidebar `utils/`) groups them by parent,
  sorted by title, re-attaching orphans and cycles to the root so none is lost
  or rendered twice, and `CategoryTreeItem` recurses into a bordered
  `Sidebar.Sub` per level. Category rows show title and an article-count pill
  only, no category icon, muted until hovered or active; on hover or focus
  the pill hides and the row reserves `pr-12` so the title truncates before
  the two icons. Each hover group is `group/kb-row` on the
  row itself (the topic row's wrapper `div`, the category `SubItem`), never the
  enclosing `group/menu-item`, so hovering a category never reveals its topic's
  menu. Deleting the selected category returns to its topic's articles.
  Category deletion goes through `useConfirmRemoveCategory`, shared with the
  categories table.
- Topics are navigated only from the `KnowledgeBaseNavigations` group in the
  main Frontline sidebar; never add a second knowledge base sidebar column.
- `TopicDrawer`, `CategoryDrawer` and `ArticleDrawer` are panel form bodies.
  `KbFormSheet` renders a real form around the public `PanelFormLayout`; fields
  use `KbFormSection` and `KbFormItem`, with the layout supplying scrolling and
  Save/Cancel controls. In a panel each `KbFormSection` after the first draws a
  divider and a small muted heading (article: Publishing, Content, Media;
  category: Placement; topic: Appearance); the first section — the record's
  own identity fields (article General, category General, topic General) —
  keeps its heading screen-reader only. Outside a panel sections stay
  `InfoCard`s. Only an explicitly typed submit button saves: implicit
  buttons inside selectors must not submit the containing form. Single-line
  `KbTextField` inputs prevent implicit Enter submission before the browser can activate an
  untyped chip removal button. Textarea newlines, IME composition and combobox
  interactions remain available; the explicit Save button submits normally.
  Submissions with no submitter or an untyped selector button are ignored.
- Dirty values and their original defaults live in plugin Jotai draft atoms
  keyed by authenticated user, record kind and record ID, or create placement
  (topic/category for articles, topic for categories), through
  `useKbPanelFormDraft` over the shared `usePanelFormDraft`. These atoms live in
  memory and do not survive a page reload. Each Jotai store installs one public
  `currentUserState` subscription for its lifetime; a user change or logout clears
  all knowledge base drafts and save state even while editors are unmounted.
  Activity/record switches preserve them, background
  refetches cannot reset dirty input, and explicit Cancel clears them.
  Successful Save acknowledges the submitted baseline. Save admission and its
  button remain blocked while captured uploads are pending; Cancel can discard
  an upload draft without accepting later callbacks.
  A background update deferred while dirty is applied when all edits are undone;
  a successful save clears that pending update before advancing the baseline.
  Restore and watch callbacks check the current record key before reading or
  writing a form session, including when a session has not initialized yet.
  Create placements are also retained per authenticated user and browser entry
  by `useKbPanelCreatePlacement`, independently of the host's latest draft slot.
  Query/filter navigation carries the accepted placement and observed host
  draft source into its new browser entry, including panel remounts; only fresh
  Create defaults select a different placement.
  Back/Forward restores the accepted topic/category even after another content
  type or placement opens Create; a fresh explicit request takes precedence on
  its active entry; navigation or unmount cancels queued microtask placement acceptance.
  User changes clear these placements and reject stale host
  defaults. Create placements keep separate drafts, so switching placement does not
  replace unfinished input. The shared helper requires `useConfirm` before
  replacing dirty defaults within one scope; dismissal keeps current values.
  A save finishing after navigation cannot close another form.
  Pending saves are shared across reopening in the same scope. A create returns
  its identifier; while that form remains open, newer edits update the confirmed
  record and the button changes to Save Changes. Undo retains its confirmed
  values. Closing a completed create moves remaining edits and upload operations
  to that saved record's draft and removes the create identity. New always starts
  a separate record; late completions cannot write into its draft.
  Logout and deletion invalidate pending save
  acknowledgements. Delete actions become busy only after affirmative confirmation;
  `useConfirm` deliberately leaves its promise unresolved on dismissal.
  Article, category and topic deletions use `useKbCloseRemovedRecord` to check
  the latest panel record on confirmed removal, before cache eviction can
  unmount the initiating row; already unmounted initiators cannot navigate.
  Removal clears the record's draft and associated category/topic placement drafts.
  A retained create-context draft is associated through its saved `createdId`:
  deletion clears that key before removing its save mapping. Per-key revisions
  invalidate mounted editors, clear/suspend their form draft and close the active
  form through its normal callback; later writes cannot recreate the deleted draft.
  Article panels reuse the article they loaded instead of querying it twice.
  Article media and the topic background image use `KbImageUpload`, composed
  from the public `Dropzone` and `useErxesUpload().uploadFile` API. A valid file
  captures its draft writer before storage starts. Network and server failures
  settle that writer without changing the field. Upload controls are disabled
  during a mutation, and Save waits for every captured upload.
  Completion merges into the latest draft, including after Details unmounts for
  Activity or another record, and consumes its operation once. Explicit Cancel,
  deletion and authentication changes invalidate old completions. Image/PDF
  replacements, including the topic `backgroundImage`, are scoped by field:
  a newer selection or Remove invalidates an
  older pending completion even after remount; separate attachment uploads merge.
  Rejected and oversized files display an error and leave retry and Cancel
  available. Closing a completed create forwards its remaining upload callbacks
  only to the saved record's retained operation; a fresh New draft stays isolated.
- `TopicColorField`'s label comes from `kb-color-required`, which already ends
  in `*`; never add a second asterisk around it (the help center appearance tab
  renders the same component).
- A category's `icon` is a free-form string in Mongo, and older data uses names
  the picker's `ICONS` list may not carry (`rocket`, `credit-card`, `lock`, …).
  `IconPicker` therefore shows an unknown stored value as itself instead of the
  "Select icon…" placeholder, so a row never looks empty and an unrelated edit
  never silently drops it. Add a missing name to `ICONS` rather than rewriting
  the stored value. Its `variant="table"` renders through
  `RecordTableInlineCell.Trigger`, so an icon cell carries no button border.
- Knowledge base tables are tuned for switching topics without a hitch; keep
  these when touching them. `KbRecordTable` mounts rows in batches of
  `PROGRESSIVE_BATCH_SIZE` (20) through `shared/hooks/useProgressiveRows`,
  restarting only when its `resetKey` (the topic id) changes, so an inline
  edit's refetch never shrinks the list. Smaller batches cost more, because
  erxes-ui rows are not memoised and each batch re-renders the earlier rows.
  Per-row text uses `shared/components/KbOverflowText`, which renders a plain
  truncated span and swaps in erxes-ui's `TextOverflowTooltip` only on hover —
  never put `TextOverflowTooltip` straight into a table cell, since every
  instance runs its own timer and forced layout. `ArticlesRecordTable` is
  `memo`ised and memoises its `KbRecordTable` element, so the `Articles` page
  must pass stable callbacks and must not subscribe to `ARTICLES` itself (the
  mutations already refetch it).
- Topic, category and article `code` sit behind a **sparse** unique index, so a
  missing code is fine but an empty string `""` counts as a value and the
  second one fails with `E11000`. Every topic and category write
  (`useSaveTopic`, `useSaveCategory`, `useEditCategoryField`) passes its doc
  through `utils/withoutEmptyCode`, which drops a blank code; a new write path
  must do the same.
- `KnowledgeBaseCategory` has **no** `topicId` field — selecting one makes the
  whole query fail with a 400. The detail query exposes `firstTopic._id`,
  which category panels use for ownership; routed lists use their route topic.
- Knowledge base GraphQL operation names are prefixed `frontlineKb*`
  (`frontlineKbTopics`, `frontlineKbArticleDetail`, `frontlineKbCategoryEdit`, …)
  even though the fields they select are the shared `knowledgeBase*` ones —
  `content_ui` queries the same fields, and operation names must stay unique
  repo-wide.
- `knowledgeBaseArticlesEdit` takes a whole `KnowledgeBaseArticleDoc` with a
  required `content`, so an inline cell edit must re-read the article detail
  first (`useEditArticleField` does) and never send a doc built from the list
  row alone — that would blank the article body.
  `ArticleDrawer` passes RHF dirty metadata to `useSaveArticle`: edit saves
  re-read required title/content/status (and scheduledDate when scheduled),
  replace only dirty fields and omit untouched optional fields. Nested dirty
  flags must contain a true leaf; metadata is snapshotted with submitted values
  before awaiting fresh data so later input belongs to the next save.
  Changed media objects/arrays are complete
  replacements; cleared image/PDF/date values are explicit nulls. Create retains
  the complete validated payload.
  Category and topic panel saves likewise snapshot dirty metadata before async
  work: category edits reread required title/icon and topic edits reread required
  title, while untouched optional fields and placement are omitted. Explicit
  description, parent and appearance clears remain part of the edited payload.
  The settings route's existing full-document contract stays separate.
- Article content and publishing sections accept only form/translation props;
  upload
  capture and invalidation callbacks belong to the media section and its
  composer. Category form sections
  are composed through `CategoryFormFields` to keep the drawer JSX shallow;
  attachment list keys use their upload URL, matching existing frontline
  attachment surfaces.
- The backend paginates topics, categories and articles with `page`/`perPage`;
  there is no cursor query for them. Knowledge base tables therefore use
  `RecordTable.Scroll` with the `*_PER_PAGE` constants, not
  `RecordTable.CursorProvider`.
- A topic's three sections are switched only by the `ToggleGroup` tabs that
  `KnowledgeBaseLayout` renders after the topic in the header breadcrumb (the
  contacts header pattern), alongside the topic/category sidebar. Add a new
  section to `SECTIONS` there and to `TKnowledgeBaseSection`, never as a
  second navigation surface.
- A parent category's article count is its own plus every descendant's
  (`countCategoryArticles`), and `useArticles` filters a `categoryId` by
  `getCategoryWithDescendantIds`, waiting for the topic's categories before it
  queries. Keep the table badge and the filter on these helpers so they never
  disagree.
- Article status is a filter-popover item and filter-bar chip, like category;
  do not promote it to a separate tab strip beside the filter.
- `ARTICLE_STATUSES` lists every status for labels, the filter and the drawer;
  `QUICK_ARTICLE_STATUSES` drops `scheduled` for the inline status cell and the
  bulk command bar, because scheduling needs a date — the cell's `Schedule…`
  item opens the drawer instead. The drawer sends `scheduledDate` only while
  the status is `scheduled`; `useUpdateArticle` resends the stored
  `scheduledDate` so an inline edit of a scheduled article passes the backend's
  date check.
- `C` is wired through `shared/hooks/useKbCreateHotkey`, which sets the page
  scope (`ArticlesPage`, `CategoriesPage`) and switches to
  `KnowledgeBaseHotKeyScope.FormSheet` while a record panel is open. The erxes
  hotkeys fire inside content-editable elements by default, so a page must
  never keep its page scope while the article editor is open. A header button
  that shows `<Kbd>C</Kbd>` must have this hook on its page.
- Every article write goes through `useUpdateArticle` in
  `articles/hooks/useArticleMutations.ts`: it re-reads the detail and sends the
  whole doc with the patch on top. Inline edits and command bar bulk edits
  (`useBulkEditArticles`) both use it; a patch touching `status` or
  `categoryId` refetches the article and category lists, because the row may
  leave the current filter and category counts change.
- `useDuplicateArticle` copies an article as a `draft` titled
  `<title> (copy)`, rebuilding every attachment through `toAttachmentInput` —
  query results carry `__typename`, which `AttachmentInput` rejects.
- Articles load one `ARTICLES_PER_PAGE` page. The Create button, `C` shortcut
  and category actions open `frontline:article` drafts with topic/category
  defaults through `openNewRecord`.
  `Articles` keeps `onCreate` stable with a latest-handler ref and `useCallback`,
  so shared panel state changes do not invalidate the memoized record table.
- The articles table reads left to right as identity, placement, state, reach,
  freshness, author, then summary: `title`, `categoryId`, `status`,
  `viewCount` (right-aligned, locale-formatted, muted at zero),
  `modifiedDate`, `createdUser` (avatar + name), `summary` (muted). Status
  badges are `success` for published, `warning` for draft and `secondary` for
  archived — archived is retired, not an error.
- Every knowledge base list refetches after a write (`refetchQueries`, or
  `client.refetchQueries` for bulk deletes) so a create, edit or delete shows up
  without a manual refresh.
- A category's `topicId` and parent, and an article's `topicId` and
  `categoryId`, always come from the knowledge base picked in the drawer (the
  route topic by default); changing that topic clears the parent or category.
  Inline edits, bulk edits and duplicates keep the route topic. The category
  drawer sends `parentCategoryId: ''` for "No parent category" — an omitted
  field would leave the old parent in place.
- The categories page's `useCategories` call uses `cache-and-network` with
  `nextFetchPolicy: 'cache-first'`, so counts changed by a write on another
  page refresh when it opens. The topics and articles lists load one page
  (`TOPICS_PER_PAGE` / `ARTICLES_PER_PAGE`) and stay current through the
  writes' `refetchQueries`; there is no load-more.
- Message reactions are read through `getMessageReactions` /
  `findOwnReaction` in `conversation-messages/utils/message.ts`
  (`reactions`, falling back to `extraData.reactions`); do not re-derive the
  fallback in components or hooks.
- Image clipboard copies reuse `isImageAttachment`, `canCopyAttachment` and
  `toPngBlob` from `conversation-messages/utils/copyAttachment.ts`; the
  Instagram proxy path only adds the `frontlineInstagramCopyImage` fallback.
- Instagram send/reaction toasts map provider errors through ordered
  `InstagramErrorRule` lists; adding a case means adding a rule with its own
  `instagram-*` i18n key, keeping existing keys and fallback copy unchanged.
- GraphQL documents interpolate no string snippets: codegen drops `${...}`
  text, so an interpolated selection is sent at runtime but missing from
  validation and the generated types. A shared field set is a `gql` fragment
  defined in this plugin. In a `gql()` document from `~/gql` it is spread by
  name only and never interpolated; the generated document embeds it
  (`ReportChartFields`). The inbox message inserted and updated
  subscriptions share `FrontlineConversationMessageFields`, so an update
  replaces a message with the same full shape. `GetTickets`,
  `ticketListChanged`, `CreateTicket`, `GetTicket` and `ticketChanged` share
  `FrontlineTicketFields` (`ticket/graphql/fragments/ticketFields.ts`), so a
  pushed or created ticket written into the list carries every field the
  list selects.
- Every module is typed from the schema: each document is
  `` gql(`...`) `` from `~/gql`, Apollo hooks take no type arguments, hook
  options are typed as `QueryHookOptions<XQuery, XQueryVariables>` from
  `~/gql/graphql`, and response types derive from the generated query types.
  `eslint.config.js` enforces this with operation_ui's rules:
  `no-restricted-imports` rejects `graphql-tag` and `gql` from
  `@apollo/client`, and `no-restricted-syntax` rejects type arguments on
  `useQuery` / `useMutation` / `useSubscription` / `useLazyQuery` /
  `useSuspenseQuery` and `subscribeToMore`. `src/gql/**` is ignored.
  The `~/gql/graphql` type import goes after the `@apollo/client` import;
  the migration's `rg` check otherwise reads across the two imports and
  reports a false hit.
- Integration types derive from the generated queries: `IIntegration` is the
  `Integrations` list row (record tables use `CellContext<IIntegration>`),
  `IIntegrationDetail` is `integrationDetail`, and `IIntegrationType` /
  `IIntegrationTypeByChannel` are the used-types entries.
- Status types derive from the generated queries: `ITicketStatus` is a
  `GetTicketStatusesByType` row, `ITicketStatusDetail` is `getTicketStatus`,
  `ITicketStatusChoice` is an accessible-status choice and
  `ITicketStatusPermissionChoice` (aliased by the pipelines `StatusItem`) a
  pipeline choice with its member lists. `useGetTicketStatus(type)` reads the
  pipeline from the route. `useGetAccessibleTicketStatuses` and
  `useGetTicketStatusesByPipeline` take `variables?: { pipelineId?: string |
null }`, fall back to the route pipeline and skip without one; never pass
  them `channelId`, which neither query declares.
- `GetTicketStatus` (`useGetTicketStatusById`) selects `type` and `color`,
  which the report status filter chip renders as the status icon.
- A hook that compacts a generated list (`useTickets`, `useGetPipelines`,
  `useGetTicketConfigs`, the channel hooks, `useFormsChannelList`) memoizes the
  result on the Apollo field. The ticket board copies `tickets` into jotai atoms
  from an effect keyed on that array, so a fresh array per render loops the
  board and starves navigation updates.
- Ticket types derive from the generated documents: `ITicket` is
  `FrontlineTicketFieldsFragment` (list rows, created tickets and board
  cards) and `ITicketDetail` is `getTicket`, which adds `isSubscribed` and
  `attachments`; `TicketPanelDetail`, `TicketDetailActions` and the retained
  legacy `TicketFields` take `ITicketDetail`. Only `_id` is non-null; pass nullable
  ids on as `?? ''`
  or `?? undefined` and read id lists with `compactList`. `useTickets` takes
  filter-shaped `variables: ITicketFilter`, like operation's `useTasks`.
  Ticket attachments go through `toTicketAttachments` / `toAttachmentInput`
  (`ticket/utils/ticketAttachments`), never `removeTypename`.
- Pipeline types derive from the generated queries: `IPipeline` is the
  `GetTicketPipelines` list row and `IPipelineDetail` is
  `getTicketPipeline`. Only the detail selects `userId`, `visibility` and
  `memberIds`, so `useTicketPermissions` takes an `IPipelineDetail` from
  `useGetPipeline`. Pipeline id lists (`memberIds`, `departmentIds`,
  `excludeCheckUserIds`, …) are `[String]` in the SDL; read them with
  `compactList`. `IConfig` is a `TicketConfigs` row and
  `ITicketConfigDetail` is `ticketConfigDetail`; `ConfigsForm` turns a
  loaded config into form values with `toPipelineConfigFormValues`.
- Conversation types derive from the generated queries: `IConversation` is
  the `Conversations` list row, `IConversationDetail` is
  `conversationDetail`, and `IConversationIntegration` is a list row's
  integration. `ConversationContext` holds `IConversationContextValue`, which
  is a list row, a detail, or both merged; detail-only fields are optional
  there. Providers map `customer` to `ICustomerInline` with
  `toCustomerInline` (rows without a customer `_id` show no customer), and
  detail views build the value with `toConversationContextValue`, whose
  `integration` comes only from `IntegrationInline`. Never cast a merged
  conversation.
- `conversationCounts` stays `JSON` (numbers keyed by integration id, kind or
  filter name); read it with `readCountMap` / `readCount` from
  `inbox/conversations/utils/conversationCounts`. `propertiesData` is narrowed
  with `isRecord`, and convert system field `logics` with `readLogicRules`.
  Date filter variables go out as ISO strings through `getDateFilterVariable`.
- `Conversation.automatedReplyControl` is an object type; select
  `{ status pausedUntil reason updatedAt updatedBy }`. Mutations whose
  optimistic response or cache write needs the type select `__typename`
  explicitly (mark as read, edit custom fields).
- The customer progress hooks have no live subscription: `conversationChanged`
  needs a conversation `_id`, and the progress queries are per customer.
- Discord hooks in `useDiscordSetup` infer from the `gql()` documents and drop
  null list items with `compactList`. `DiscordConversationChannel` is the
  `discordConversationChannels` row; consumers default its nullable
  `channelName` and a participant's `avatar` where they render. A participant's
  `userId` and `name` are non-null in the schema. `DiscordChannelsNav` reads
  the typed `CONVERSATION_COUNTS` through `readCountMap`. Discord repair sends
  `discord-messenger` when the route has no integration type.
- `facebookGetPost` and `instagramGetPost` return `attachments` as image URL
  strings (`[String]`), not attachment objects. `FacebookPostTrigger`,
  `IgPostTrigger` and `PostMediaCard` drop null entries with `isDefined` and
  use each string as the image source.
- Messages reach the renderers only through `toMessage`
  (`inbox/conversation-messages/utils/toMessage`): every message hook (inbox,
  pinned, form widget, Facebook, Instagram) maps its generated rows with it,
  while subscriptions and `updateQuery` keep writing the generated rows.
  `IMessage` is that normalized shape: nulls are `undefined`, `content` and
  `createdAt` are strings, and JSON is parsed by the lenient zod schemas in
  `inbox/types/messageSchema.ts`, whose outputs are the message sub-types
  (`IMessagePoll`, `IMessageEmbed`, `ITelegramMessageData`, ...). Each leaf
  falls back on its own and objects pass undeclared keys through, because
  forwarding sends snapshots back to the server. A reply without a
  `messageId` and a reaction without a `senderId` are dropped.
  `formWidgetData` and `botData` pass through unparsed; Facebook rows add
  `toFacebookMessageExtras` for `botData`, `source` and `relatedMessage`.
  Facebook reply delivery is read from the add mutation's `extraData` with
  `readFacebookDelivery`.
- Mail internal notes also pass through `toMessage`; pagination and
  subscription-triggered merges retain the generated query rows in Apollo.
  Mail thread rows use their own generated `MailMessage` selection, whose
  optional stored fields remain nullable. Known delivery strings are narrowed
  with `toMailDeliveryStatus` before rendering a delivery badge.
- Each pipeline mail mutation hook passes its generated document directly
  to `useMutation`, preserving its result and variable inference. Only toast
  callbacks and the awaited integration refetch options are shared through
  `usePipelineMailMutationOptions`; never widen a generated document to
  untyped `DocumentNode` in a helper.
- `IResponseTemplate` is the `ResponseTemplates` list row; `name`, `content`
  and `channelId` are nullable because the Mongoose schema requires none of
  them. Template pickers (inbox suggestions, `ResponseTemplateSelector`, note
  suggestions) read rows through `toResponseTemplateText`, which defaults
  `name` and `content` to `''`. Creating a template replaces its draft panel
  with the saved record from `responseTemplatesAdd._id`.
- Facebook and Instagram message queries select `__typename`, because their
  subscriptions write inbox messages into those lists under the provider
  typename.
- Integration hooks drop null list items with `compactList` and adapt
  `PageInfo` through `@/shared/utils/cursorList`. Query variables follow the
  `id ? { ... } : undefined` plus `skip` pattern; `channelId` is required by
  the `Integrations` query.
- `Integration.details` stays `JSON` because its shape depends on the kind.
  Readers narrow it with `isRecord` from `@/shared/utils/isRecord` (a copy of
  operation's) and `typeof` checks, never casts; `MailIntegrationDetail` reads
  `details.data`.
- `useIntegrationEditField` sends only the edit mutation's variables (`_id`,
  `name`, `channelId`, `brandId`); a null row `channelId` goes out as `''`,
  which keeps the integration's channel. The detail query selects `channelId`,
  which the Facebook, Instagram, mail and Discord edit forms send back.
- Report outputs stay nullable as the schema declares them, except the call
  report's `day` fields, which `frontline_api` declares non-null. Null list
  items are dropped with `isDefined` from `erxes-ui`, either in the hook or in
  the component that maps the list, before anything renders or computes.
  Components default null scalars where they render or compute. Tightening a
  report output to non-null is a `frontline_api` contract change, not a UI
  cast.
- Call notes stream through `CALL_CONVERSATION_NOTE_INSERTED`
  (`CallConversationNoteInserted`), the call module's own subscription to
  `conversationMessageInserted` with exactly the note selection.
  `useCallConversationNotes` consumes it with `useSubscription` and writes the
  note into the `callConversationNotes` cache entry with `cache.updateQuery`;
  it does not share the inbox `CONVERSATION_MESSAGE_INSERTED` document.
- Call integrations come back typed: `operators` is `[CallOperator]`,
  `callsGetConfigs` is `[CallConfig]` whose `value` is `JSON` (only string
  values become `callConfigs` entries), `callExtensionList` is
  `[CallExtension]`, and `callQueueList` is `[CallQueueStatistic]`. Call hooks
  that return a list drop null rows with `isDefined`, and components default
  null integration fields where they render.
- Facebook bots share one selection: the `FacebookMessengerBotListFields`
  fragment in `integrations/facebook/graphql/queries/facebookBots.ts` backs
  `FACEBOOK_BOTS_LIST` and both bot save mutations, so a saved bot is written
  into the list cache with every field the list reads. A save mutation never
  selects less than that fragment. `IFacebookBot` is the fragment type,
  `IFacebookBotDetail` the form query and `IFacebookBotProfile` the trigger
  profile query.
- Instagram bots save through `ADD_INSTAGRAM_BOT` / `UPDATE_INSTAGRAM_BOT`,
  whose results stay `JSON`, so a save refetches `INSTAGRAM_BOTS_LIST` and
  `INSTAGRAM_BOTS_TOTAL_COUNT` instead of writing the cache. `IInstagramBot` is
  the list row, `IInstagramBotDetail` the form query (also the form context's
  `instagramMessengerBot`) and `IInstagramBotProfile` the trigger profile
  query.
- Knowledge base documents share the `FrontlineKb*Fields` fragments in
  `knowledgebase/graphql/queries.ts`, spread by name. `ITopic`, `ICategory`,
  `IArticle` (list rows), `ITopicDetail`, `IArticleDetail` and
  `IKnowledgeBaseTopic` (the messenger FAQ preview's topic content) are derived
  from those queries; `ITopicDoc`, `ICategoryDoc` and `IArticleDoc` stay the
  local input shapes. `ICategoryFields` is `FrontlineKbCategoryFieldsFragment`,
  the category embedded in a topic: the sidebar tree, `CategoryDrawer` and
  `groupCategoriesByParent` (generic over `TCategoryNode`) take it, and
  `ICategory` adds `authors`. `withoutEmptyCode` and `useConfirmRemoveCategory`
  accept the schema's `null`. `useTopics`, `useTopicOptions`, `useCategories`
  and `useArticles` memoize their filtered lists, because the knowledge base
  tables and sidebar memoize on them. A topic's brand is read from
  `brand._id` (the schema has no `brandId` output).
- Help center documents share the `HelpCenterConfigFields` and
  `CustomDomainFields` fragments, spread by name. `IHelpCenter` is
  `HelpCenterConfigFieldsFragment`, `ICustomDomain` is
  `CustomDomainFieldsFragment`, and the CMS, client portal, form and topic
  option types are derived from their option queries. The config input,
  styles, header and footer interfaces stay the local form/input shapes;
  `toHelpCenterConfigInput` drops null list items and defaults null scalars
  when it turns a stored config into that input.
- Cursor lists typed from the schema go through
  `@/shared/utils/cursorList` (a copy of operation's adapter): the shared
  `PageInfo` SDL from `erxes-api-shared` declares its booleans nullable, while
  the `erxes-ui` record table helpers need booleans. Hooks read rows with
  `compactList`, page info with `toCursorPageInfo`, and merge `fetchMore`
  pages with `mergeCursorList`. Delete the adapter once the shared `PageInfo`
  is non-null.
- Ticket activities stream through `useSubscription(ACTIVITY_CHANGED)` with
  `ignoreResults`: `created` appends to the `getTicketActivities` cache entry
  and bumps `totalCount`, `removed` evicts the `TicketActivity` and lowers
  it, and `updated` lands through the normalized cache. `IActivity`, `INote`,
  `ITicketNoteAttachment`, `ITicketNoteMailDelivery` and `ITicketReplyTarget`
  are derived from the activity and note documents; a read-only note renders
  its stored attachments with their nullable fields rather than as
  `IAttachment`.
- Form `leadData` stays `JSON` (the frontline widgets read it too); the form
  UI reads it only through `LEAD_DATA_SCHEMA`, whose every leaf falls back on
  its own so a malformed value never drops the rest of a form. `IForm` is a
  forms-list row, `IFormDetail` the form detail, and a stored field validator
  is narrowed through `FIELD_VALIDATOR_SCHEMA`. A form's `numberOfPages` is the
  number of steps in its `steps` record.
- An Erxes Messenger's `messengerData` and `uiOptions` stay `JSON` (the
  messenger widget and the shared integration detail read them as scalars);
  the setup reads them only through `EM_MESSENGER_DATA_SCHEMA` /
  `EM_UI_OPTIONS_SCHEMA`, where every leaf, list item and map entry falls back
  on its own. `IEMIntegrationDetail` is the setup's integration detail.
- An Erxes Messenger needs a brand: `EM_CONFIG_SCHEMA.brandId` is required,
  matching the `brandId: String!` of the create, edit and save mutations
  (the brand field's own `rules` never ran under `zodResolver`). The create and
  edit variables carry only the arguments those mutations declare; ticket
  configs go through `integrationsSaveMessengerTicketData`.
- Facebook and Instagram config hooks keep only string config values, the
  same way `useCallGetConfigs` does. Facebook integration repair always sends
  a `kind` (the route's integration type, falling back to
  `facebook-messenger`, the same kind its re-auth URL uses).
- Knowledge base article attachments follow `AttachmentInput`: `name` is
  required on input though nullable on output, so the article drawer and
  article duplication map stored attachments through `toKbAttachment`
  (`knowledgebase/utils`; null `name` becomes `''`) before they reach the form
  or a mutation.
- Facebook and Instagram bot tables read a row's `account` / `page` name from
  `cell.row.original` (falling back to `-`), never from a cast of
  `cell.getValue()`.
- Bot persistent menus and ice breakers without an `_id` cannot be targeted by
  a trigger, so Facebook and Instagram trigger code drops them with
  `hasBotItemId` (`widgets/automations/modules/facebook/components/bots/utils`).
  The bot forms narrow a stored menu `type` and `tag` through
  `facebookBotFormSchema` / `instagramBotFormSchema` instead of casting.
- `useFacebookBotAutomations` reads core `automations` triggers, whose
  `config` is core-owned `JSON`; `isBotTriggerConfig` narrows it before the
  bot id is compared.
- `useTransferCall` refetches the extension list by its document
  (`CALL_EXTENSION_LIST`), not by an operation-name string.
- `ReportChartFilters` is the `TicketReportFilter` input a card builds and
  sends; `SavedReportChartFilters` is the `ReportChartFields` selection a card
  restores from. Restoring reads the saved shape and drops null items before
  setting the filter atoms, and applies `visualType` only when
  `isResponsesChartType` accepts it.
- `useTicketList` normalizes `reportTicketList` once (`toTicketList`,
  memoized on the Apollo field): null rows are dropped and counts and pages
  default, so `TicketList`, its columns and the fetch-more merge read a
  non-null shape. The list columns pass nullable member ids and descriptions
  on as `undefined`.
- The call SLA missed reason is the schema's `String`, so
  `getMissedReasonMeta` in `report/call/components/SlaSection/slaUtils.ts`
  falls back to neutral metadata for a reason without an entry in
  `MISSED_REASON_META`.
- `CustomLegendContent` takes recharts' `DefaultLegendContentProps` handler
  signatures (`data`, `index`, `event`), so a `Legend` content callback is
  written `(props) => <CustomLegendContent {...props} />` with no annotation.
  Item enter reports that item; leaving the legend container reports the last
  hovered item, so a pie chart's highlight clears only when the pointer leaves
  the legend.
- `src/gql/` is generated and gitignored; `build` and `serve` depend on the
  `codegen` target, which depends on `gateway:schema:compose`. Build inputs hash generated TypeScript through `dependentTasksOutputFiles` so backend schema changes invalidate the bundle.
  `pnpm dev:uis` starts remotes without `dependsOn`, so
  `scripts/start-ui-dev.js` runs `codegen` once and then `codegen:watch`
  beside the dev server. `codegen:watch` has no `dependsOn` and stays out of
  `serve`, because a watcher never exits.
- Codegen reads only `backend/gateway/generated/schema.graphql`. Change public contracts in their owning backend; generated SDL is ignored and regenerated through Nx.
- Operation names are unique within the plugin even ignoring case, because
  codegen PascalCases them into type names. `refetchQueries` strings name
  operations, so a rename updates them in the same change.
- A document variable is non-null wherever the frontline_api argument is:
  `ConversationMessageAdd($conversationId)`, `ConversationMarkAsRead($id)`,
  `ResponseTemplatesEdit($id)`, `TicketCreateNote($contentId)`,
  `AddTicketStatus($type)`, and `[String!]!` for
  `ChannelAddMembers($memberIds)` and `FormsRemove($_ids)`. Codegen rejects a
  nullable variable in a non-null position, so a backend tightening changes
  the documents in the same change.
- The Facebook message-trigger condition schema is one flat object keyed by a
  `type` enum, not a discriminated union, so its derived types index the fields
  directly; `Extract<..., { type: ... }>` on it collapses to `never`.
- `Sheet.Header` is a fixed 40px row. A header with a visible second line (subtitle, record number, description) adds `h-auto py-2` so it sizes to its content; detail-page title rows are `h-10`, level with `PageHeader`.
- Every in-app `Link`/`navigate` target starts with `/frontline/…`. A relative `to="frontline/tickets…"` resolves against the current route, so each click appends another `frontline/tickets` segment (`/frontline/tickets/frontline/tickets/…`). The tickets sidebar channel rows (`TicketNavigations`) link to `/frontline/tickets?channelId=…&pipelineId=…`.

## Validation

- Call smoke: take a call and wait past a SIP REGISTER refresh; the widget stays
  in-call. Ring the same extension from a second phone during the call; it gets
  busy and the first call keeps audio. Hang up the second ring; the first call
  survives. Answer by double-clicking; one 200 OK goes out and the button stays
  disabled until the call connects. Turn off, then Reconnect; the badge returns
  to Online. Close the popover mid-call and reopen it; the duration keeps
  counting. End a call; the widget history shows it without a reload.

- Ticket deletion smoke: confirm Delete on A, open B while the request is pending,
  then finish it; B stays open. Keep A selected and confirm a stacked parent returns.
  Cancel a confirmation, reopen Actions and retry Delete.
- Help Center lifecycle smoke: upload an image, switch Activity before completion,
  return and confirm the image and any newer input survive. Repeat with Save
  attempted during the upload, and explicit discard, deletion and logout before upload
  completion. Remove a preview before its upload finishes and confirm it stays
  removed; select replacement images in succession and keep the newest selection.
  Verify failed/oversize uploads release Save and leave Cancel usable. Save
  during a valid pending upload stays blocked; after completion, save and reopen
  the record to confirm the image persisted. Create twice after a failed upload
  and confirm the second request has no previous ID.
  Delete A, open B while pending and confirm B stays open; keep A selected and
  confirm its stacked parent returns.

- Channel workspace smoke: open a channel, switch between every section and
  several integrations and confirm the rail stays put and the URL follows;
  add a member, pipeline, form and integration and confirm the rail's counts
  and Connected group update without a refresh; open an unknown channel id and
  confirm the not-found state. From the channel list choose `Edit` and land on
  General; change the icon and name, Discard, then Save and confirm the rail
  header updates; as a non-admin confirm the fields are locked. Open Personal
  channel and confirm it lands on General with the `Private` badge and no
  Members section; connect an integration there and confirm the URL stays under
  `/personal-channel`; open `/frontline/settings/channels/<personal id>` and
  confirm it redirects to the personal workspace. Open Integrations config,
  switch providers and confirm the rail stays put and the URL follows; as a
  SaaS organization confirm Facebook and Instagram are absent and
  `/config/facebook` redirects.

- `frontline_ui:build` explicitly depends on `erxes-ui:build` and
  `frontline_ui:codegen`. Keep those project dependencies explicit: shared
  plugin-local aliases can otherwise infer optional-plugin build cycles.

- Ticket smoke: create from a board column and a contact; confirm defaults and
  contact associations. Enter only a name, only a description, and only a custom
  property in separate drafts, request another draft and dismiss/approve the
  discard prompt. Visit Activity or another row and reopen the draft; confirm
  all edits and contact defaults return. With a slow create pending, reopen the
  same draft and confirm Save stays disabled; a late success must not rebase newer
  edits or change a same-context draft that was affirmatively discarded/replaced.
  Escape in the editor or discard dialog
  must leave that draft intact. Upload B while A exists, remount through Activity
  or a permission reload, then remove A; only B must remain. Repeat with the
  removal pending first. Delete
  a ticket opened from a customer or company and confirm the parent remains open
  and its ticket list drops the deleted ticket without refreshing the page.
- Ticket permission smoke: open a ticket whose status excludes the current user
  from editing, in both the record panel and legacy detail. Attachments still
  open or play, external media stays covered until revealed, and no upload or
  removal control appears. Repeat while permission queries load or fail, then
  confirm an assigned user can edit a private pipeline when its status allows.
- Knowledge base full-screen smoke: expand an article from a topic's list —
  the header shows the actions menu and minimize; minimize lands on that
  topic's articles with the article in the side panel; Delete from the page
  returns to the list; Duplicate keeps the user on the article.
- Knowledge base panel smoke: open article/category/topic drafts, edit fields,
  visit Activity or another record, then return and confirm edits remain.
  Switch create placement, use Back/Forward, change a background filter and
  repeat with panel remounts; the original topic/category and field draft must
  return. While a create is pending, reopening must keep Save guarded; after
  confirmation, newer edits must update the confirmed ID. Undo those edits and
  confirm the saved values stay visible. Close a completed create and use New;
  it must create a separate record. Try oversized files, network upload failure
  and retry, and Save during a slow upload, including after Activity/remount.
  Discard only the selected placement. Change users and verify old defaults and
  drafts do not return. Enter in a single-line field must neither remove a reaction chip nor
  save; textarea, IME and selector Enter must keep their normal behavior.
  Edit title while another view changes status/summary and confirm saving does
  not revert those changes; clearing media or leaving scheduled status must
  persist the explicit clear. Verify the supported Activity empty state.
- Help Center panel smoke: edit General and Appearance, switch tabs, visit
  Activity or another record and reopen; confirm unsaved values remain separate
  for each user/new/record scope. Dismiss then affirm dirty Cancel. While create
  is pending, remount without creating again. Finish the request, then create
  another Help Center and confirm a new ID. Change the full config
  elsewhere, then dismiss/affirm overwrite and repeat after a retained-create
  fresh read; read errors or missing records must preserve input for retry.
  Enter in a single-line settings input must not save; textarea, IME, selectors
  and the portalled colour picker must retain their normal behavior. Explicit
  Save persists settings. Activity uses the public platform list and its
  loading/empty behavior, including its existing query-error limitation.
- Settings smoke: open channels, pipeline sections, statuses, response
  templates, ticket configs and submissions from lists and legacy links.
  Verify selected-record scope, loading/error states, save/cancel and deletion
  after switching records. Check channel/response/config/pipeline/status/member
  draft restoration after an Activity switch, dirty field replacement confirmation
  and nested Escape. Start response creation on a slow connection, switch to
  Activity and back, and confirm Create remains blocked until that request settles.
  Save channel A, open channel B before A finishes and confirm B stays open;
  input typed after an edit submission must survive its completion. Completed
  creates must clear submitted values even after reopening or typing during save.
  Repeat late-save navigation for pipeline creation, status edits and member
  additions; the newer record and its stack must stay open. Check two-user edits
  for untouched-field preservation and ticket-config conflict confirmation.
  Reopen a pending config save, use Back after creation, and open a new-config
  direct link for a pipeline with an existing config. Add members twice without
  resending successful IDs. Dirty field editors must block Next, Previous and
  dragging, and closing must offer discard confirmation.

- Integration panel smoke: create and edit each supported provider from its
  channel and catalog, visit Activity or another record and reopen; confirm
  fields and wizard steps remain scoped by user, record, provider and channel.
  Rename an integration inline while another field is dirty; Save must retain
  the newer name and any input typed during that save. Delete A, open B before
  removal finishes, and confirm B remains open; staying on A returns to its
  stacked parent or closes a standalone panel after confirmed removal.
  Call and Call Pro saves refetch the originating provider detail document with
  its integration ID before acknowledging success, including after its editor
  unmounts. Reopening must retain that save before a later field is submitted.
  Verify successful saves/deletion clear only the affected draft and a newer
  edit survives an earlier save acknowledgement. Confirm slow social creates
  cannot repeat through remounts; failed creates retain input and allow retry.
  Test blocked Facebook login and OAuth account resume, Discord partial-channel
  failure/retry, and Messenger configuration edits across its tabs and remounts.
  Check Edit A → Add → Edit A, inline/admin renames before Save, and nested edits
  beside server changes. Reopen a slow Messenger, Call, Call Pro or Telegram create:
  Save remains locked and success opens one created record. Fail a Messenger
  settings write after creation and confirm retry uses its existing record.
  Refresh Telegram after connecting, reopen Add, and connect a different bot.
  Discord Enter must not create before its final step; blocked Instagram popups
  must release the login control.
  Mail must submit only from its final confirmation step after sending readiness
  succeeds; readiness errors expose retry without losing fields. Telegram setup
  and disconnect regressions retain lost-response reconciliation, callback
  precedence and independent local/provider cleanup outcomes.

- Smoke: open `/frontline/knowledgebase` — it lands on the first topic's
  articles. Create a topic from the sidebar `+`, add a category from its
  `...` menu, click the category and create an article in it — the tree, its count
  and the table update without a reload. Open another topic and confirm the
  previous one closes and its articles open; click a category, then the
  topic again to return to its full list; move between `articles`, `categories` and
  `kbsettings` and confirm the current topic stays open.
  Rename an article inline, change its status and category, filter by status,
  bulk-delete from the command bar, edit and delete a category from the
  sidebar, then delete the topic from its `kbsettings` danger zone.
- Smoke: open a form whose `leadData.steps` is missing (or whose fields lack
  `pageNumber`) in `/frontline/forms/:formId`; the Content step lists every
  saved field. Add a field and save; its submissions still show every column.
  Save forms with zero, duplicate or gapped step orders; their public forms
  must navigate through every step once and retain existing submission values.
  Mix missing page numbers with zero-based pages; missing pages belong to the
  first step. Reject a page-layout save and verify both the saved steps and
  field pages stay unchanged, then retry successfully. Include adding a new
  step without moving any existing fields and repairing a malformed `steps`
  value, plus removing an inferred step when stored steps are absent.
  Missing or invalid step orders must keep distinct field pages apart.
- `pnpm nx run frontline_ui:codegen --skip-nx-cache` - validates every
  document against the composed gateway schema;
  `build` and `serve` run it first.
- `pnpm nx build frontline_ui`
- `pnpm nx test frontline_ui` — includes the knowledge base sidebar's
  `groupCategoriesByParent` and `withoutEmptyCode` specs.
- `pnpm nx lint frontline_ui` from the repository root; distinguish existing
  baseline lint failures from regressions in touched files.
- `pnpm exec tsc --noEmit -p frontend/plugins/frontline_ui/tsconfig.app.json`
  and the corresponding `tsconfig.spec.json` check; compare diagnostics against
  the base with the same dependency resolution before attributing failures.
- `project.json` defines `build`, `serve`, `serve-static`, `test`, `codegen`
  and `codegen:watch`.
- Smoke: Pipeline → Ticket statuses → Create automation with two statuses
  opens the builder on a "Ticket status changed" trigger and a split with two
  empty branches named after them.
- `pnpm nx test frontline_ui` — the project defines a Jest test target for
  Telegram setup/rendering and inbox composer regression coverage.
  Composer send regression tests import `hooks/composer/useComposerSend`;
  keep them aligned with the production hook when composer paths change.
- Telegram smoke: config-page personal/team inbox links, production callback
  defaults, local tunnel validation, saved callback preservation, optional
  connection names, private/group/topic history,
  native replies, note isolation, media playback/open links, link cards and
  poll labels. Verify switching conversations during a send preserves the new
  draft, and other providers retain their reply and partial-delivery behavior.
- Telegram recovery smoke: retry setup after a lost integration-create response
  and confirm it resumes webhook registration without another integration;
  select files in quick succession and confirm the combined size guard includes
  pending uploads and releases capacity after removal or composer reset.
- Smoke (move to channel): in `frontline/settings/channels/:id`, open each of
  Integrations, Pipelines, Forms, Surveys and Response templates, use `⋮` →
  `Move to channel`, pick another channel and confirm the row leaves this list
  at once, shows up under the destination channel, and is still there after a
  reload. Select two forms and move them from the command bar; selecting forms
  from two channels on `/frontline/forms` must leave that button disabled.
- Smoke (conversation rail): open a conversation that has a customer; the
  rail shows Tickets and Deals tabs listing that customer's tickets and deals,
  and "+" in each creates one already linked to the customer.
- Smoke (help center): open `/frontline/helpcenter`, change a name inline, then
  open the drawer and pick a client portal on **General** and save a colour on
  **Appearance**; reload and confirm both persisted. The website picker must
  list each client portal once by name, and the trigger must read back that name
  after the pick, in the drawer and in the table cell alike; typing a domain in
  the picker's search must still find it. The network tab must show `helpCenterConfig` /
  `helpCenterConfigUpdate` for all three writes, `getClientPortals` only as the
  website picker's option list, and no `knowledgeBase*` operation other than the
  topic picker's option list.
- Smoke (help center CMS): with the content plugin enabled, open a help
  center's **General** tab, pick two CMSes and save; reload and confirm both
  badges return. A CMS whose client portal has no app token must be refused
  with a toast and stay unselected, and a help center saved before `cmsConfigs`
  existed must open with its old CMS already selected.
- Smoke (knowledge base embed): open a topic's `kbsettings` page and open its
  embed script dialog; the snippet must carry that topic's `_id` and
  `Copy Script` must put it on the clipboard. Editing a help center must show
  the same snippet on its own **Embed** tab for the topic picked on
  **General**, with `Copy Script` turning into `Copied!` for three seconds, a
  prompt to pick one when `kbTopicId` is empty, and no Embed tab at all while
  creating one. Paste the snippet into a plain HTML page served from another
  origin: a corner button opens the topic's categories and articles (inline
  inside a `<div data-erxes-kbase>` when the page has one).
- Smoke (knowledge base counts): on a topic's `categories` page a parent such as
  `1. ТАНИЛЦУУЛГА` shows the sum of its subcategories' articles; its badge
  opens `articles?categoryId=<parent>` listing every subcategory's article.
  The sidebar's per-category counts match those badges. In the article drawer, switching the knowledge base clears the
  category, and saving moves the article to that topic's list and counts.
  Moving a parent category from its drawer takes its subcategories and their
  articles along; the articles page's "records found" matches the topic's
  article count, duplicated articles included.
- Smoke (help center footer): on **Appearance** open the Footer card, press
  "Start from the built-in columns", rename a heading, add a link and remove
  another, then save and reload — the drawer shows what was saved and
  `localhost:3900` renders those columns. Emptying every column and saving
  brings the site's built-in Support / Knowledge base / Account columns back.
- Smoke (conversation properties): open a conversation, click the side
  widget's **Properties** tab (matches the Settings icon), edit a field
  through `FieldsInDetail` and confirm it saves and survives a reload; the
  tab renders in one column even in the widget's narrow (sheet) layout.
- Smoke: open `/frontline/inbox` and confirm the sidebar shows `Me` then
  `Team inbox`; that `Me` lists the personal channel's integration types with
  their counts and a header total (empty state when there is no personal inbox);
  that expanding a team channel loads its types and clicking one filters the
  conversation list by that channel and type; that clicking the channel row
  itself clears the type filter; that team channels list in name order;
  that quiet channels fold behind the "N quiet teams" row
  and expand when it is clicked; and that creating a channel from `Team inbox`
  adds it to that group without a reload.
- Smoke (mail): open a mail conversation and confirm the thread loads the newest
  20 messages with "Show earlier messages" above them when more exist; that a
  message with quoted history shows the `•••` toggle and expands it; that an
  external image is hidden until "Show images" is pressed while an inline image
  from the message's own attachments renders straight away; that a link opens in
  a new tab; and that a reply which the server could not deliver shows the
  failure with a working resend instead of a success toast.
- Smoke (mail drafts): build Email Received → AI Agent → Draft Email Reply,
  mail the inbox twice, and confirm two draft cards appear without a reload,
  each naming the mail it answers; edit one and save, send it and see it join
  the thread, delete the other after confirming.
- Smoke (mail sending): with a Cloudflare account connected, open Integrations
  config and confirm the card names the domain replies leave through and shows the
  quota underneath. Break it by revoking the token's Email Sending permission and
  running _Update worker_: the card must say sending is inactive, name the step
  that failed, and keep reporting the inbound connection as healthy.
- Smoke (mail add wizard): add a mail inbox and confirm each step gates the next —
  step 1 will not advance without a name and a brand, and Create is only enabled
  once `mailSendingReadiness` reports `ready`. Step 3 must name the domain replies
  leave from. Unset the deployment's `MAIL_SENDING_ACCOUNT_ID` on a workspace with
  no Cloudflare connection: step 3 must block with the reason and a link to
  Integrations config instead of offering a credentials form. The done step names
  both the forwarding address and where replies will leave from.
- Smoke (mail delivery check): open a mail integration's edit dialog, press
  "Check connection", and confirm a healthy deployment reports success with the
  tenant and endpoint, while an unset `MAIL_WORKER_URL` or a wrong
  `MAIL_WEBHOOK_SECRET` reports the failure inline instead of a success state.
- Smoke: in the automation builder attach a Facebook message action to a
  `frontline:facebook.comments` trigger and confirm the sequence header shows
  the single-message notice and every "Add …" button is disabled once one
  message exists; attach the same action to a `frontline:facebook.messages`
  trigger and confirm five messages are still allowed.
- Smoke: with `CALLPRO_ENABLED` off, the channel integrations list must not show
  the Call Pro card. With it on, add a Call Pro line (name, phone number, record
  URL, brand), confirm the dialog shows the webhook URL to point the PBX at, and
  open a Call Pro conversation — the recording plays, and a conversation with
  several candidates shows the picker until a customer is chosen, after which
  the picker is replaced by the confirm/switch control without a reload.
