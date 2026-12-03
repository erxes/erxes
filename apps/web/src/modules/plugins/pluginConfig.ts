import type { Icon as TablerIcon } from '@tabler/icons-react';
import {
  DASHBOARD_WIDGET_PREVIEWS,
  type TAssistantAgent,
  type TAssistantAgentCardProps,
  type TContactContentType,
  type TDashboardWidget,
  type TPanelRecordType,
  type TPluginIntegration,
  type TPluginReport,
  type TPluginReportProps,
  type TPluginSettingsPage,
  type TFieldGroupLimit,
  type TRecordContacts,
  type TRecordDataFields,
  type TRecordDraftProps,
  type TDraftExtensionProps,
  type TRecordExtension,
  type TRecordExtensionProps,
  type TRecordSection,
  type TRecordSectionProps,
  type TRecordSlotProps,
  type TRecordTab,
  type TRelationTab,
  type TRelationTabProps,
} from 'erxes-ui';
import { IntegrationKey, PluginRecordType } from '@erxes/core-contract';
import type { UseQueryOptions } from '@tanstack/react-query';
import type { ComponentType, ElementType } from 'react';
import { z } from 'zod';
import type { LoadedPluginConfig } from './types';

const isComponent = (value: unknown) =>
  typeof value === 'function' || (typeof value === 'object' && value !== null);

const isFunction = (value: unknown) => typeof value === 'function';

const component = <P>() => z.custom<ComponentType<P>>(isComponent);

export const AGENT_RECORD_TYPE = 'core:agent';

/** Where a plugin's pages mount: `/<path>`, however its `path` is written. */
export const pluginBasePath = (path: string) => `/${path.replace(/^\/+|\/+$/g, '')}`;

/**
 * A plugin's apps: each of its `modules`, a page module (`./<name>`) at its own `/<path>` with its
 * own tab; without modules, one at the plugin's `path`, loaded as `./<plugin name>`; none with
 * `page: false`.
 */
export const pluginApps = (
  config: Pick<LoadedPluginConfig, 'name' | 'path' | 'icon' | 'page' | 'modules'>,
) => {
  if (config.page === false) return [];

  return config.modules?.length
    ? config.modules
    : [{ name: config.name, path: config.path, icon: config.icon }];
};

/** Whether `path` is a page of one of the plugin's apps. */
const underApps = (bases: string[], path: string | null | undefined) =>
  bases.some((base) => path?.startsWith(`${base}/`) ?? false);

const Icon = component<{ className?: string }>();

const TabIcon = z.custom<TablerIcon>(isComponent);

const Config = z.object({
  name: z.string().min(1),
  path: z.string().min(1),
  icon: Icon.optional(),
  page: z.boolean().optional(),
  modules: z
    .array(z.object({ name: z.string(), path: z.string(), icon: Icon.optional() }))
    .optional(),
  checkAccess: z.custom<() => Promise<boolean>>(isFunction).optional(),
  recordSections: z.unknown().optional(),
  recordTypes: z.unknown().optional(),
  relationTabs: z.unknown().optional(),
  recordExtensions: z.unknown().optional(),
  settings: z.unknown().optional(),
  integrations: z.unknown().optional(),
  dashboardWidgets: z.unknown().optional(),
  reports: z.unknown().optional(),
  assistantAgents: z.unknown().optional(),
  floatingWidget: z.unknown().optional(),
});

const FloatingWidget = component().optional();

/** A settings page is one of the plugin's own, under one of its apps' paths. */
const settingsPageSchema = (bases: string[]) =>
  z.object({
    path: z
      .string()
      .refine((path) => underApps(bases, path), `is not under ${bases.join('/ or ')}/`),
    label: z.string().min(1),
    icon: z.custom<ElementType>(isComponent).optional(),
  }) satisfies z.ZodType<TPluginSettingsPage>;

const RecordSection = z.object({
  contentType: z.custom<TContactContentType>(
    (value) => value === 'core:customer' || value === 'core:company',
  ),
  title: z.string().min(1),
  icon: z.custom<ElementType>(isComponent),
  component: component<TRecordSectionProps>(),
});

const RecordTab = z.object({
  value: z.string().min(1),
  label: z.string().min(1),
  icon: TabIcon,
  expandedOnly: z.boolean().optional(),
  after: z
    .custom<TRecordTab['after']>((value) => value === 'detail' || value === 'activity')
    .optional(),
  component: component<TRecordSlotProps>(),
}) satisfies z.ZodType<TRecordTab>;

const RelationTab = z.object({
  name: z.string().min(1),
  title: z.string().min(1),
  icon: TabIcon,
  hosts: z.array(z.string().min(1)).optional(),
  component: component<TRelationTabProps>(),
}) satisfies z.ZodType<TRelationTab>;

/**
 * Sections on plugins' record types, on the Detail tab, in a draft or both, and lines on their
 * cards, and on a made agent's Setup (`core:agent`). Core's customers and companies take
 * `recordSections` instead, or `hosts: 'all'`.
 */
const RecordExtension = z
  .object({
    name: z.string().min(1),
    hosts: z.union([
      z.literal('all'),
      z
        .array(
          z
            .string()
            .regex(/^[^\s/:]+:[^\s/:]+$/, 'is not <plugin>:<thing>')
            .refine(
              (type) => type === AGENT_RECORD_TYPE || !type.startsWith('core:'),
              'is core’s: use recordSections',
            ),
        )
        .min(1),
    ]),
    title: z.string().min(1),
    icon: z.custom<ElementType>(isComponent),
    Detail: component<TRecordExtensionProps>().optional(),
    New: component<TDraftExtensionProps>().optional(),
    Card: component<TRecordSlotProps>().optional(),
  })
  .refine(
    (extension) => (extension.Detail ?? extension.New ?? extension.Card) !== undefined,
    'draws neither Detail, New nor Card',
  ) satisfies z.ZodType<TRecordExtension>;

const DashboardWidget = z.object({
  name: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  icon: z.custom<ElementType>(isComponent),
  preview: z.enum(DASHBOARD_WIDGET_PREVIEWS).optional(),
  size: z.object({ w: z.int().positive(), h: z.int().positive() }).optional(),
  component: component<object>(),
}) satisfies z.ZodType<TDashboardWidget>;

const Report = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/, 'is not lower-case-with-dashes'),
  title: z.string().min(1),
  icon: z.custom<ElementType>(isComponent),
  permission: z.string().min(1).optional(),
  component: component<TPluginReportProps>(),
}) satisfies z.ZodType<TPluginReport>;

const Integration = z.object({
  key: IntegrationKey,
  icon: TabIcon,
  tabs: z
    .array(z.object({ value: z.string().min(1), label: z.string().min(1), component: component() }))
    .min(1),
}) satisfies z.ZodType<TPluginIntegration>;

const AssistantAgent = z.object({
  key: IntegrationKey,
  icon: z.custom<ElementType>(isComponent),
  Card: component<TAssistantAgentCardProps>().optional(),
}) satisfies z.ZodType<TAssistantAgent>;

/** The address a `detailPath` gives a sample id, if it gives one. */
const samplePath = (detailPath: (id: string) => unknown) => {
  try {
    const path = detailPath('id');

    return typeof path === 'string' ? path : null;
  } catch {
    return null;
  }
};

/** A record type is the plugin's own (`<name>:<thing>`) and its page is under one of its apps'. */
const recordTypeSchema = (name: string, bases: string[]) =>
  z.object({
    contentType: z
      .string()
      .regex(/^[^\s/:]+:[^\s/:]+$/, 'is not <plugin>:<thing>')
      .refine(
        (type) => type.toLowerCase().startsWith(`${name.toLowerCase()}:`),
        `does not start with "${name}:"`,
      ),
    title: z.string().min(1),
    newTitle: z.string().min(1).optional(),
    icon: z.custom<ElementType>(isComponent),
    detailPath: z
      .custom<(contentId: string) => string>(isFunction)
      .refine(
        (detailPath) => underApps(bases, samplePath(detailPath)),
        `does not give a page under ${bases.join('/ or ')}/`,
      ),
    Title: component<TRecordSlotProps>(),
    Actions: component<TRecordSlotProps>().optional(),
    Detail: component<TRecordSlotProps>(),
    tabs: z.array(RecordTab).optional(),
    New: component<TRecordDraftProps>().optional(),
    contacts: z
      .custom<(contentId: string) => UseQueryOptions<TRecordContacts, Error, TRecordContacts>>(
        isFunction,
      )
      .optional(),
    activity: z.string().min(1).optional(),
    dataFields: z
      .object({
        type: PluginRecordType.refine(
          (type) => type.startsWith(`${name.toLowerCase()}.`),
          `does not start with "${name}."`,
        ),
        values: z.custom<TRecordDataFields['values']>(isFunction),
        save: z.custom<TRecordDataFields['save']>(isFunction),
        limits: z
          .array(
            z.object({
              key: z.string().regex(/^[a-z][a-z0-9_]{0,29}$/),
              label: z.string().min(1),
              options: z.custom<TFieldGroupLimit['options']>(
                (value) => typeof value === 'object' && value !== null,
              ),
            }),
          )
          .max(5)
          .optional(),
        appliesTo: z.custom<NonNullable<TRecordDataFields['appliesTo']>>(isFunction).optional(),
      })
      .refine((value) => !value.limits?.length || value.appliesTo, {
        path: ['appliesTo'],
        error: 'needed with limits',
      })
      .optional(),
  }) satisfies z.ZodType<TPanelRecordType>;

/** The entries of a list that parse; a broken one is logged and left out. */
const validEntries = <T>(
  remote: string,
  key: string,
  value: unknown,
  schema: z.ZodType<T>,
): T[] => {
  const list = z.array(z.unknown()).optional().safeParse(value);

  if (!list.success) {
    console.error(`[plugins] ${remote}: ${key} is not a list`);

    return [];
  }

  return (list.data ?? []).flatMap((entry, index) => {
    const parsed = schema.safeParse(entry);

    if (parsed.success) return [parsed.data];

    console.error(`[plugins] ${remote}: ${key}[${index}] is not valid`, parsed.error.issues);

    return [];
  });
};

/**
 * A plugin's `CONFIG`, with only its well-formed sections, record types, relation tabs, record
 * extensions, settings pages, integrations, dashboard widgets, reports, assistant agents and
 * floating widget; null when it has no name or path.
 */
export const parsePluginConfig = (remote: string, value: unknown): LoadedPluginConfig | null => {
  const config = Config.safeParse(value);

  if (!config.success) return null;

  const {
    recordSections,
    recordTypes,
    relationTabs,
    recordExtensions,
    settings,
    integrations,
    dashboardWidgets,
    reports,
    assistantAgents,
    floatingWidget,
    ...rest
  } = config.data;

  const widget = FloatingWidget.safeParse(floatingWidget);

  if (!widget.success) console.error(`[plugins] ${remote}: floatingWidget is not a component`);

  const bases = pluginApps(rest).map((app) => pluginBasePath(app.path));

  const sections: TRecordSection[] = validEntries(
    remote,
    'recordSections',
    recordSections,
    RecordSection,
  );

  return {
    ...rest,
    recordSections: sections,
    recordTypes: validEntries(
      remote,
      'recordTypes',
      recordTypes,
      recordTypeSchema(rest.name, bases),
    ),
    relationTabs: validEntries(remote, 'relationTabs', relationTabs, RelationTab),
    recordExtensions: validEntries(remote, 'recordExtensions', recordExtensions, RecordExtension),
    settings: validEntries(remote, 'settings', settings, settingsPageSchema(bases)),
    integrations: validEntries(remote, 'integrations', integrations, Integration),
    dashboardWidgets: validEntries(remote, 'dashboardWidgets', dashboardWidgets, DashboardWidget),
    reports: validEntries(remote, 'reports', reports, Report),
    assistantAgents: validEntries(remote, 'assistantAgents', assistantAgents, AssistantAgent),
    floatingWidget: widget.success ? widget.data : undefined,
  };
};
