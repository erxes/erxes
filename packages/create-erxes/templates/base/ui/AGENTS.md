# ui

The Module Federation remote `__id___ui`. web loads `./config` (`CONFIG`)
and renders `./__id__` (the `__Pascal__` export) under `/__id__/*`.

- `rsbuild.config.ts` declares web's shared singletons with `import: false`,
  reading the list from `erxes-ui/federation`, so it follows the installed
  erxes-ui. A missing name bundles a second copy and breaks at runtime.
- A feature is a folder in `src/modules` (`src/modules/items`); what features
  share sits in `src`, such as `src/orpc.ts`. A folder's own
  files import as `./`; anything else as `@/<feature>/…` (`src/modules`) or
  `~/…` (`src`), set in `tsconfig.json` and `rsbuild.config.ts`. Lint refuses `../`.
- Build pages from `erxes-ui` components and its root export. The host provides
  React, the router, the query client and erxes-ui, and web's stylesheet styles
  erxes-ui's components.
- Read `node_modules/erxes-ui/CATALOG.md` before writing a component, hook or
  helper. It lists every erxes-ui export with what it is for, and the core screen
  each kind of page copies.
- Any Tailwind class works, on erxes-ui's tokens (`bg-muted`, `text-sm`,
  `md:grid-cols-2`). `src/styles.css` builds the plugin's own utilities, and
  `src/__Pascal__.tsx` passes them to `addPluginStyles`, which adds only the
  classes web's stylesheet lacks. erxes-ui's design rules hold here too (its
  `AGENTS.md`, enforced by `vp run check`): no inline styles or raw colours.
- Charts: add `recharts` to the plugin and draw the chart with it, inside
  erxes-ui's `ChartContainer`: `<BarChart responsive data={rows}>` fills the
  container and follows its size, with no wrapper or fixed size. Its `Tooltip`
  and `Legend` take erxes-ui's `ChartTooltipContent` and `ChartLegendContent`
  as `content`.
- The plugin's API goes through `src/orpc.ts`:
  `useQuery(orpc.items.list.queryOptions(...))`,
  `useMutation(orpc.items.create.mutationOptions(...))`. Types come from
  `api/src/router.ts`; after a mutation, invalidate `orpc.<group>.key()`. Its query
  keys start with the plugin's name, because every plugin shares web's query cache:
  without it, two plugins' `me` procedures answer each other. A key written by hand
  starts with `PLUGIN` too.
- Core's API goes through `orpc` from `@erxes/core-contract/client`, the client
  web uses, with the member's own session; import it as `core` beside the
  plugin's `orpc`: `useQuery(core.users.get.queryOptions({ input: { id } }))`.
  It shares web's query cache, and the member needs the core permission the
  procedure asks for (`team.view` for team members).
- Members: `SelectMember.Field`, `SelectMember.InlineCell`, `MemberInline` and
  `useMembersById` from erxes-ui, given `members={memberQueries}` from
  `@erxes/core-contract/client`. `src/modules/items/ItemsPage.tsx` has a member filter
  and a "Created by" column. erxes-ui's `EntityPicker` is the searchable list
  under them, for a picker of the plugin's own records.
- Pages look and behave like core's: follow the `ui-patterns` skill.
- Lists have core's bar (`src/modules/items/ItemsPage.tsx`): erxes-ui's `ViewBar` with
  `ListFilter`, given the list's fields and, for `member` fields, `members={memberQueries}`
  (a `tags` query for `tags` fields, `contacts={contactSearchQueries}` for `customer` and
  `company` fields). It draws the bar itself, in erxes or on its own. Its conditions and search live in the
  address; `useListFilterParams()` hands them to the list's query, and the API
  applies them with `@erxes/plugin-sdk/filter`'s `compileFilter`, core's own compiler, on a map
  of the same paths to columns (`FILTER_FIELDS` in `api/src/modules/items/items.ts`). No search boxes, toggle
  tabs or pickers in a row above the table. Another display (board, cards, a chart) is an
  entry in erxes-ui's `DisplayMenu`, the list's own as a `TListDisplayOption`, read back with
  `useListDisplay`. Give both the record type
  (`recordType={ITEM_TYPE}`): in erxes the bar then shows the member's saved
  views as tabs, and the filter offers to save one, as on core's customers.
- Records open in core's side panel, like a customer: core draws the panel and
  `CONFIG.recordTypes` (`src/config.tsx`) fills its slots, the item's `Title`, `Subtitle`,
  `Detail` and `New` (`src/modules/items/ItemPanel.tsx`), and `Summary` for key figures and the
  next step. A name is a `RecordLink` (`NameCell` in `src/modules/items/ItemsPage.tsx`),
  `useOpenRecord()` opens a record from any other control, and `/__id__/:id` renders erxes-ui's
  `RecordPage` for the expanded record; its `listPath` is the list a deleted or closed record
  goes back to, when that isn't the plugin's first page. A plugin's records of other records'
  customers are `relationTabs`, a tab of those records or a line of their Related list (the
  `ui-patterns` skill). A settings page is a route of the plugin's
  (`/__id__/settings/<page>`) that `CONFIG.settings` lists (`{ path, label, icon }`),
  drawn in the plugin's own layout and opened from an `AppLayoutFooterLink` in the
  plugin sidebar's `footer`; a plugin with several pages lists them in its own
  settings. Core's settings show one link per plugin, to its first page. Fields members
  add to a record type (Data Extensions) are its `dataFields` (`type: '__id__.item'`,
  `values(id)` of the record's `custom_fields` by field id, `save(id, patch)`, and
  `limits` for groups shown on some records only, with what each record is in): core keeps the
  fields (`dataFields.list`, `dataFieldGroups.list`) and draws them under their groups in
  the Fields tab; they are set up in Settings › Data model,
  `/settings/data-model/fields/__id__.item`, which the plugin's own settings link when it
  has any. The API keeps the values and checks a patch with core's `dataValues.check`
  before saving. Tiles for core's
  home dashboard are `CONFIG.dashboardWidgets`: `name`, `title`, `icon`, `preview`,
  `size` and a `lazy` `component`, which core draws as the tile's body under the
  title. A tile or list that leads to one part of a record opens it on that tab:
  `useOpenRecord().open({ contentType, contentId, tab: 'leave' })`. Forms are core's
  `PanelFormRow` rows, the label above the control, with Cancel and Save at the bottom; nothing
  saves until Save. An action's questions are a `RecordActionForm` in the record. Dialogs are
  for confirmations, not forms.
- An agent the API runs (the manifest's `agents`, `api/src/modules/helper`) talks in core's
  one assistant chat, never a chat of the plugin's. `CONFIG.assistantAgents` gives each its
  `icon` and a `Card` about what the conversation is about (`instance`), which core pins above
  it; core adds the agent's name, summary and the plugin's badge. Open it with erxes-ui's
  `assistantAgentPath({ plugin: PLUGIN, agentKey, instance })`, as the item panel's "Ask helper"
  does (`src/modules/helper/Helper.tsx`).
- A made agent's page in core's Home › AI team hosts a plugin's part for it, the record type
  `core:agent`: a `recordExtensions` entry with that host draws its `Detail` under Setup, and a
  `relationTabs` entry its tab, both given the agent's id as `contentId`.
- A plugin that only draws inside other screens (record extensions, relation tabs, the agent
  page) sets `CONFIG.page: false`: core then gives it no app tab, apps-menu entry or route, and
  the remote needs no `./__id__`. Its `recordTypes` and `settings` need a page, so core leaves
  them out.
- Something that must outlive a page, such as a softphone during a call, is
  `CONFIG.floatingWidget`: one component core mounts once on every page and keeps
  across navigation, in the bottom-right corner above the page. Load it lazily,
  like the slots.
- Text uses `t(key, 'English default')` from `react-i18next`. Core shows the config's words (the
  app's name, tab labels, section and widget titles) in the member's language by looking them up in the
  plugin's namespace, its `name`, with the English as the key. Add them from `src/config.tsx`
  with react-i18next's getI18n and i18next's addResourceBundle, so they are there before core
  draws them.
- To pick a segment (a shared customer or company view), list
  `orpc.views.list({ recordType: 'customer' })` and offer only the ones with
  `shared: true`: the member's own views are in the answer too, and the API's
  `views.matches` refuses them. The fields the manifest declares need no UI:
  core shows them on records, in columns and in the filter.
- Development: `pnpm dev:ui` serves `http://localhost:__uiPort__/remoteEntry.js`;
  web loads it from the manifest's `UI_ENTRY_URL` or from its own
  `PUBLIC_PLUGINS=__id___ui@http://localhost:__uiPort__/remoteEntry.js`.
