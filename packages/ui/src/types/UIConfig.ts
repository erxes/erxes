import type { Icon } from '@tabler/icons-react';
import type { BadgeProps } from '../components/badge';
import type { TContactContentType } from '../modules/records/contacts';
import type { RecordRef } from '../modules/records/openRecord';
import type { UseQueryOptions } from '@tanstack/react-query';
import type { Crumb } from '../modules/layout/components/AppBreadcrumb';

/** Every schematic the widget catalog can draw for a dashboard widget. */
export const DASHBOARD_WIDGET_PREVIEWS = [
  'bar',
  'line',
  'area',
  'pie',
  'table',
  'list',
  'kpi',
  'heatmap',
  'progress',
] as const;

/** The schematic a dashboard widget shows in the widget catalog. */
export type TDashboardWidgetPreview = (typeof DASHBOARD_WIDGET_PREVIEWS)[number];

/**
 * A plugin's tile for core's home dashboard.
 * It shows in the widget catalog, under the plugin's name, to members who may use the plugin.
 * A member places it at most once.
 */
export type TDashboardWidget = {
  /** Unique within the plugin, e.g. `open-tickets`: a saved tile names it. */
  name: string;
  title: string;
  description?: string;
  icon: React.ElementType;
  /** The schematic the catalog draws; the icon when left out. */
  preview?: TDashboardWidgetPreview;
  /** Grid units on a 12-column grid when placed; 6 × 6 when left out. */
  size?: { w: number; h: number };
  /**
   * The tile's body, under core's header with the title; it scrolls when taller than the tile.
   * A `lazy` one loads when the tile first shows.
   */
  component: React.ComponentType;
};

/** What a plugin report is given: the trail to it, for its breadcrumb. */
export type TPluginReportProps = {
  /** Reports, then the plugin's name; the report adds its own title last. */
  crumbs: Crumb[];
};

/**
 * A plugin's report in core's Reports app, at `/reports/<plugin>/<name>`. The app's sidebar lists
 * it under the plugin's name, for members who may use the plugin and hold `permission`.
 * The component draws the whole page: its header (the crumbs, its title, its filters) and body.
 */
export type TPluginReport = {
  /** Unique within the plugin, e.g. `daily-sales`: the last part of its address. */
  name: string;
  title: string;
  icon: React.ElementType;
  /** The permission its data needs, e.g. `ecommerce.overview.view`; any member's when left out. */
  permission?: string;
  /** A `lazy` one loads when the report first opens. */
  component: React.ComponentType<TPluginReportProps>;
};

/** What a record section is given: the customer or company it shows on. */
export type TRecordSectionProps = {
  contentType: TContactContentType;
  contentId: string;
};

/**
 * A plugin's section on a customer's or company's detail in core's panel.
 * It sits under core's own sections, e.g. the customer's deals. One that crashes shows its
 * error, not the panel's.
 */
export type TRecordSection = {
  contentType: TContactContentType;
  /** The section's heading. */
  title: string;
  icon: React.ElementType;
  component: React.ComponentType<TRecordSectionProps>;
};

/** What each slot of a plugin record is given: the record. */
export type TRecordSlotProps = RecordRef;

/**
 * The customers and companies a record is about.
 * Its relation tabs list records of these.
 */
export type TRecordContacts = { customerIds: string[]; companyIds: string[] };

/** A plugin record type's own tab, after core's Detail or Activity tab. */
export type TRecordTab = {
  value: string;
  label: string;
  icon: Icon;
  after?: 'detail' | 'activity';
  /** Show this tab only when the record is expanded. */
  expandedOnly?: boolean;
  /** Show this tab only in the side panel: the record's own page shows it in another tab. */
  panelOnly?: boolean;
  component: React.ComponentType<TRecordSlotProps>;
};

/**
 * Props of a plugin record type's `New` slot, the draft form.
 * The draft is saved as the record on Save.
 */
export type TRecordDraftProps = {
  /** What its opener passed (`useOpenRecord().openNew(type, defaults)`), e.g. a stage. */
  defaults: Record<string, unknown>;
  /** Call with the saved record's id: the record takes the draft's place in the panel. */
  onCreated: (id: string) => void;
  /** Leaves the draft: back to the record it came from, else closes the panel. */
  onCancel: () => void;
};

/**
 * A Data Extensions field's value, as JSON. Text, a number, yes/no, a `YYYY-MM-DD` date, an
 * option's value or a list of them, or a composite value (an address, a currency amount).
 */
export type TDataValue =
  | string
  | number
  | boolean
  | null
  | TDataValue[]
  | { [key: string]: TDataValue };

/**
 * A plugin record type's Data Extensions fields, edited in core. The plugin
 * keeps the values in its records' `custom_fields` by field id. Core keeps the fields of `type` (Settings › Data model) and
 * draws them, grouped by field group, as the record's Fields tab, editable; the plugin checks a
 * patch with core's `dataValues.check` (passing the record's `appliesTo`) and saves what it
 * answers.
 */
export type TRecordDataFields = {
  /** The record type the fields are defined on, `<plugin>.<type>`, e.g. `operation.task`. */
  type: string;
  /** The record's values by field id, as query options; core refetches them after a save. */
  values: (contentId: string) => UseQueryOptions<Record<string, TDataValue>>;
  /** Saves a patch of values by field id; `null` clears one. */
  save: (contentId: string, patch: Record<string, TDataValue>) => Promise<unknown>;
  /**
   * What a field group can be limited to, as old sales' groups were to boards and pipelines
   * (`team`, `project`): the group shows only on records in one of the picked ids of each.
   * The plugin passes a record's `appliesTo` to `dataValues.check`, which skips the rest.
   */
  limits?: TFieldGroupLimit[];
  /** What a record is in, by the limits' keys (`{ team: [id] }`); needed with `limits`. */
  appliesTo?: (contentId: string) => UseQueryOptions<Record<string, string[]>>;
};

/** One thing a plugin's field groups can be limited to. */
export type TFieldGroupLimit = {
  /** The key in the group's `appliesTo`: lower case letters, digits and `_`. */
  key: string;
  /** What it lists, in the plugin's words ("Teams"). */
  label: string;
  /** The choices, as query options. */
  options: UseQueryOptions<{ value: string; label: string }[]>;
};

/**
 * A record type a plugin shows in core's side panel. Core draws the panel as it draws a
 * customer's: a bar with Back, the records it was opened from, expand and close; the heading
 * (`Title`, `Subtitle`); the tabs (Detail, the type's own `tabs`, Fields, Activity), with every
 * allowed plugin's relation tabs, listed under Related at the end of Detail from three up; resizing, the address
 * `?panel=/detail/<contentType>/<id>`, drafts. The plugin fills the slots. Open one with
 * `useOpenRecord().open({ contentType, contentId })`, a draft with `openNew(contentType)`.
 */
export type TPanelRecordType = {
  /** `<plugin name>:<thing>`, e.g. `sales:deal`; it must start with the plugin's `name`. */
  contentType: string;
  /** What one is called, e.g. "Deal": a draft's header reads "New deal". */
  title: string;
  /**
   * A draft's whole header, in place of "New <title>", for a record that is an action rather
   * than a thing ("Transfer asset custody", 3.x's `addLabel`). In the plugin's words, like `title`.
   */
  newTitle?: string;
  icon: React.ElementType;
  /**
   * The record's own page, where the panel's expand button leads: a route of the plugin's,
   * under its `path`, that renders `<RecordPage contentType contentId />`.
   */
  detailPath: (contentId: string) => string;
  /** The record's name, large under the header, editable in place if the plugin wants. */
  Title: React.ComponentType<TRecordSlotProps>;
  /**
   * The line under the name: the status, changed in place, and whom the record is for, as a
   * `ContactLink`, so a click reaches the customer.
   */
  Subtitle?: React.ComponentType<TRecordSlotProps>;
  /**
   * What leads the record, above its fields: `RecordFacts` (two to four key figures) and
   * `RecordNextStep` (what to do now), which a `RecordActionForm` replaces while an action asks
   * something. Core spaces what it renders; render nothing when there is nothing to say.
   */
  Summary?: React.ComponentType<TRecordSlotProps>;
  /** The header's own actions (a "more" menu), before expand and close. */
  Actions?: React.ComponentType<TRecordSlotProps>;
  /**
   * The Detail tab: what the record is made of (an order's lines, a description) first, then
   * `PanelSection`s of `PanelField` rows, the empty ones marked `empty`.
   */
  Detail: React.ComponentType<TRecordSlotProps>;
  tabs?: TRecordTab[];
  /**
   * One of its `tabs` that the record's own page opens on and lists first, beside Detail, as an
   * issue's page opens on its description. Without it the page opens on Activity.
   */
  pageTab?: string;
  /** A record not created yet; without it, the type has no drafts. */
  New?: React.ComponentType<TRecordDraftProps>;
  /**
   * The record's customers and companies, as query options (often the record's own query with
   * `select`). Without it, plugins' relation tabs don't show on this type.
   */
  contacts?: (contentId: string) => UseQueryOptions<TRecordContacts, Error, TRecordContacts>;
  /** A timeline type of the plugin's manifest (`timelines`): core's Activity tab shows it. */
  activity?: string;
  /**
   * Data Extensions fields the plugin keeps the values of: core adds a Fields tab, and the
   * record type's fields are set up in Settings › Data model, which the plugin's settings link.
   */
  dataFields?: TRecordDataFields;
};

/** Props of a relation tab: the record it shows on, and its contacts. */
export type TRelationTabProps = TRecordSlotProps & TRecordContacts;

/** One of a relation tab's records, as a row of the Related list. */
export type TRelatedRecord = RecordRef & {
  title: string;
  /** Under the title: a date, an amount, who it is with. */
  detail?: string;
  status?: string;
  /** The status's colour; grey when left out. */
  statusVariant?: BadgeProps['variant'];
};

/** How many records a relation tab holds, and the latest of them. */
export type TRelatedRecords = { total: number; records: TRelatedRecord[] };

/**
 * A plugin's list of its own records on other records' panels.
 * It lists the plugin's own records of the same customers and companies: a customer's deals.
 * Core shows `component` as a tab. A record with three such lists or more gathers them under
 * Related, at the end of its Detail: the title, and with `related` how many and the latest two;
 * the title opens the tab, which a member can pin.
 * Shown on the record types `hosts` names: core's customers or companies (their contacts are
 * themselves), and plugin record types that give `contacts` (a task's deals). A record clicked in it opens
 * on top in the same panel (`useOpenRecord().open`), and Back returns. `core:agent` adds it as a
 * tab of a made agent's page in Home › AI team, between Access and Try it, with no contacts:
 * what the plugin did as that agent.
 */
export type TRelationTab = {
  /** Unique within the plugin, e.g. `deals`. */
  name: string;
  title: string;
  icon: Icon;
  /**
   * The record types it shows on (`core:customer` alone, `tasks:task`, `core:agent`); none:
   * customers and companies.
   */
  hosts?: string[];
  component: React.ComponentType<TRelationTabProps>;
  /**
   * How many records it holds and the latest few (two show), as query options: the list's own
   * query with a small limit. Without it the Related list shows only the title.
   */
  related?: (props: TRelationTabProps) => UseQueryOptions<TRelatedRecords, Error, TRelatedRecords>;
  /**
   * The record type its "+" opens a draft of, and what the draft starts with: a deal for this
   * customer. Null hides the "+", e.g. from a member who may not add one.
   */
  draft?: (
    props: TRelationTabProps,
  ) => { contentType: string; defaults?: Record<string, unknown> } | null;
};

/** What a draft section saves once its record exists. It gets the new record's id. */
export type TDraftExtensionSave = (contentId: string) => Promise<unknown>;

/** What a draft section gives its host through its `ref`: its save. */
export type TDraftExtensionHandle = { save: TDraftExtensionSave };

/** A change to a record's customer and company; what it leaves out stays. */
export type TRecordContactsChange = { customerId?: string | null; companyId?: string | null };

/**
 * A record's or draft's customer and company, shared with extensions.
 * Its host shares them with other plugins' sections: a deal's decide the cars a repair shop
 * offers for it. They change as the member changes them.
 */
export type TRecordExtensionContacts = {
  customerId: string | null;
  companyId: string | null;
  /**
   * Sets them, when the host lets sections do it: a car picked for a deal with no customer gives
   * the deal the car's driver.
   */
  onChange?: (change: TRecordContactsChange) => void;
};

/** Props of a record extension's section on the record's Detail tab. */
export type TRecordExtensionProps = TRecordSlotProps & {
  /** The record's customer and company, when its host shares them. */
  contacts?: TRecordExtensionContacts;
};

/**
 * Props of a record extension's section in another plugin's draft.
 * The draft's type, what its opener passed, and the `ref` the section sets its save on with
 * `useImperativeHandle(ref, () => ({ save }), [its input])`.
 */
export type TDraftExtensionProps = {
  /** The draft's record type, e.g. `sales:deal`. */
  contentType: string;
  /** What the draft's opener passed (`useOpenRecord().openNew(type, defaults)`), e.g. a car. */
  defaults: Record<string, unknown>;
  /** The draft's customer and company as the member fills them in, when its host shares them. */
  contacts?: TRecordExtensionContacts;
  /** The host runs its `save` once it saved the draft as a record. */
  ref?: React.Ref<TDraftExtensionHandle>;
};

/**
 * A plugin's sections and card line on another plugin's record type.
 * A repair shop's vehicle on a deal. The type's plugin chooses where they go: on the record's
 * Detail tab with `RecordExtensions`, in its draft with `useDraftExtensions`, which saves each
 * section after the record, and on its cards with `RecordCardExtensions`. Each section is drawn
 * under its title; each part is kept apart if it crashes. With `hosts: 'all'` core draws its
 * `Detail` on every record itself, under each plugin record's Detail and on customers and
 * companies; its `New` and `Card` go wherever a type's plugin places them. With `core:agent`
 * among its hosts, core draws its `Detail` as a card of a made agent's Setup in Home › AI team,
 * under its title, after the Team card and before Save: the plugin's own settings for that agent,
 * which it saves itself.
 */
export type TRecordExtension = {
  /** Unique within the plugin, e.g. `vehicle`. */
  name: string;
  /**
   * The record types it extends, e.g. `sales:deal` or `core:agent` (a made agent's Setup), or
   * `'all'` for every record.
   */
  hosts: string[] | 'all';
  title: string;
  icon: React.ElementType;
  /** Its section on the record's Detail tab. */
  Detail?: React.ComponentType<TRecordExtensionProps>;
  /** Its section in a draft of the record. */
  New?: React.ComponentType<TDraftExtensionProps>;
  /**
   * Its line on the record's cards, such as a deal's on a board: text only, no buttons, since a
   * click on the card opens the record. A board draws many at once, so it reads them in batches.
   */
  Card?: React.ComponentType<TRecordSlotProps>;
};

/**
 * A plugin's settings page; core's settings link the first one.
 * The page is a route of the plugin's own, under its `path`, e.g. `/frontline/settings/tags`,
 * drawn in the plugin's layout and opened from its sidebar's `AppLayoutFooterLink`.
 */
export type TPluginSettingsPage = {
  /** The page's address, under the plugin's `path`. */
  path: string;
  label: string;
  icon?: React.ElementType;
};

/** A tab on an integration's page. Its `value` is the address key (`?tab=`). */
export type TIntegrationTab = {
  /** Unique on the page, e.g. `overview`: a link or reload opens the tab it names. */
  value: string;
  label: string;
  /** Drawn under core's tabs; a `lazy` one loads when its tab first shows. */
  component: React.ComponentType;
};

/**
 * An integration package's logo and tabs in Settings › Integrations.
 * `key` is its server definition's key (`defineIntegration`); `tabs` follow Overview.
 */
export type TIntegrationUI = {
  key: string;
  /** The image's address, e.g. an imported PNG or SVG. */
  logo: string;
  tabs?: TIntegrationTab[];
};

/**
 * The icon and tabs of a plugin integration in Settings › Integrations. The manifest's
 * `integrations` declare it (name, summary, category, countries, permission) and core lists it
 * with the state the plugin reports; this adds its icon and tabs, by the same `key`. Its page is
 * `/settings/integrations/<plugin name>.<key>`: core draws the header (mark, name, summary,
 * state, where it works) and the tabs, and the plugin each tab's content.
 */
export type TPluginIntegration = {
  /** The key of an integration the manifest declares, e.g. `facebook`. */
  key: string;
  icon: Icon;
  /** Its page's tabs, Overview first. */
  tabs: TIntegrationTab[];
};

/** Props of a plugin agent's card in core's assistant chat. */
export type TAssistantAgentCardProps = {
  /** The manifest agent's key, e.g. `helper`. */
  agentKey: string;
  /** The plugin's id for what the conversation is about, e.g. an item's id. */
  instance: string;
  /** The conversation, or null before its first message. */
  threadId: string | null;
};

/**
 * How core's assistant chat shows one of the plugin's agents.
 * One of its manifest's `agents`: the chat draws the agent's conversations with this icon, the manifest's name and summary and
 * the plugin's title, and pins the `Card` above them. Open one with `assistantAgentPath`.
 */
export type TAssistantAgent = {
  /** A manifest `agents[].key`, e.g. `helper`. */
  key: string;
  icon: React.ElementType;
  /** What the conversation is about, such as the item: shown above it, hidden when it fails. */
  Card?: React.ComponentType<TAssistantAgentCardProps>;
};

/** A plugin's card on a question of a new member's onboarding. */
export type TOnboardingCard = {
  /** Unique within its list, at most 40 characters, e.g. `front-desk`. */
  key: string;
  /** Its English text; core shows the plugin's translation when it has one, and saves what it shows. */
  label: string;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
};

/**
 * The cards a plugin puts first on core's onboarding questions.
 * Picking one offers the plugin's goal, else its first app, as what to do first.
 */
export type TPluginOnboarding = {
  /** At most two, for members who hold one of the plugin's permissions; none: its apps. */
  roles?: TOnboardingCard[];
  /** At most one, for owners. */
  businessKinds?: TOnboardingCard[];
  /**
   * What to do first in the plugin: at most two, for owners and members who hold one of its
   * permissions. Each opens the plugin's first app.
   */
  goals?: TOnboardingCard[];
};

/**
 * A plugin UI's `CONFIG`, exported from its `./config` remote.
 * web reads `name`, `path`, `icon`, `page`, `modules`, `checkAccess`, `recordSections`, `recordTypes`,
 * `relationTabs`, `recordExtensions`, `settings`, `integrations`, `dashboardWidgets`,
 * `assistantAgents`, `onboarding` and `floatingWidget`; its first module renders under `/<path>/*`. The other
 * fields come from erxes 3.x and web ignores them.
 */
export type IUIConfig = {
  name: string;
  path: string;
  icon?: React.ElementType;
  /** The plugin's settings pages; core's settings link the first for members who may use the plugin. */
  settings?: TPluginSettingsPage[];
  /** The icon and tabs of the integrations its manifest declares, in core's Settings › Integrations. */
  integrations?: TPluginIntegration[];
  /** Sections on core's customer and company detail, shown to members who may use the plugin. */
  recordSections?: TRecordSection[];
  /** The plugin's records core's side panel opens, for members who may use the plugin. */
  recordTypes?: TPanelRecordType[];
  /** Tabs on other records' panels listing the plugin's records of their contacts. */
  relationTabs?: TRelationTab[];
  /** Sections on other plugins' records and drafts, for members who may use the plugin. */
  recordExtensions?: TRecordExtension[];
  /** Tiles in core's home dashboard catalog, for members who may use the plugin. */
  dashboardWidgets?: TDashboardWidget[];
  /** Pages in core's Reports app, for members who may use the plugin. */
  reports?: TPluginReport[];
  /**
   * One component web mounts once beside the app shell, on every page, for members who may use
   * the plugin, and keeps mounted across navigation (a softphone). It sits in the bottom-right
   * corner above the page.
   */
  floatingWidget?: React.ComponentType;
  /** Its agents' look in core's assistant chat, for members who may use the plugin. */
  assistantAgents?: TAssistantAgent[];
  /** Its cards on core's onboarding questions: the member's role, the owner's kind of business, what to do first. */
  onboarding?: TPluginOnboarding;
  i18n?: boolean;
  i18nNamespace?: string;
  /**
   * erxes platform versions this plugin is built for, as a semver range
   * (e.g. `'~3.2'`, `'>=3.2.25 <3.4'`). Core warns, and still loads the
   * plugin, when the running platform is outside the range.
   */
  platform?: string;
  navigationGroup?: {
    name: string;
    defaultPath?: string;
    icon: React.ElementType;
    /**
     * @deprecated Ignored by core-ui since 3.2.25: a plugin draws its own
     * sidebar by wrapping its routed entry in `AppLayout`. Kept so existing
     * configs still type-check; it will be removed in a later minor release.
     */
    content?: () => React.ReactNode;
    /**
     * @deprecated Ignored by core-ui since 3.2.25; see `content`.
     */
    subGroup?: () => React.ReactNode;
  };
  /**
   * `false`: the plugin has no page of its own, only parts it draws in other screens (record
   * extensions, relation tabs, a made agent's page). Web gives it no app tab, apps-menu entry or
   * route, and ignores `modules`; its record types and settings pages, which need a page, are left
   * out. Left out: it has its apps.
   */
  page?: boolean;
  /**
   * Its apps: each gets its own tab and mounts at `/<path>/*`, rendering the remote's
   * `./<name>`. Record and settings pages go under one of them. None: one app at `path`.
   * A plugin whose manifest `extends` core sits with core's modules; one that extends a plugin,
   * right after that plugin's.
   */
  modules?: {
    name: string;
    icon?: React.ElementType;
    path: string;
    hasAutomation?: boolean;
    hasRelationWidget?: boolean;
    hasSegmentConfigWidget?: boolean;
  }[];
};
