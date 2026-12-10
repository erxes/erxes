import type {
  TAssistantAgent,
  TDashboardWidget,
  TPanelRecordType,
  TPluginIntegration,
  TPluginReport,
  TPluginSettingsPage,
  TRecordExtension,
  TRecordSection,
  TRelationTab,
} from 'erxes-ui';
import type { ComponentType } from 'react';
import type { parseOnboarding } from './pluginOnboarding';

/** What a plugin UI exposes as `./config` (`CONFIG`). */
interface PluginConfig {
  name: string;
  path: string;
  icon?: ComponentType<{ className?: string }>;
  /** `false`: no page of its own, so no app tab, apps-menu entry or route. */
  page?: boolean;
  modules?: { name: string; path: string; icon?: ComponentType<{ className?: string }> }[];
  /** Hides the plugin from people it is not for (e.g. HR: linked employees). */
  checkAccess?: () => Promise<boolean>;
  /** Mounted once beside the app shell on every page, kept across navigation (a softphone). */
  floatingWidget?: ComponentType;
}

export interface LoadedPluginConfig extends PluginConfig {
  /** The well-formed ones of the plugin's sections on customers and companies. */
  recordSections: TRecordSection[];
  /** The well-formed ones of the plugin's records shown in core's side panel. */
  recordTypes: TPanelRecordType[];
  /** The well-formed ones of the plugin's tabs on other records' panels. */
  relationTabs: TRelationTab[];
  /** The well-formed ones of the plugin's sections on other plugins' records and drafts. */
  recordExtensions: TRecordExtension[];
  /** The well-formed ones of the plugin's settings pages; core's settings link the first. */
  settings: TPluginSettingsPage[];
  /** The well-formed ones of the plugin's tiles in Settings › Integrations. */
  integrations: TPluginIntegration[];
  /** The well-formed ones of the plugin's tiles for the home dashboard. */
  dashboardWidgets: TDashboardWidget[];
  /** The well-formed ones of the plugin's pages in core's Reports app. */
  reports: TPluginReport[];
  /** The well-formed ones of its agents' looks in core's assistant chat. */
  assistantAgents: TAssistantAgent[];
  onboarding: ReturnType<typeof parseOnboarding>;
}

export interface LoadedPlugin {
  /** Module Federation remote name, e.g. `hr_ui`. */
  remote: string;
  /** The installed plugin's name, e.g. `hr`; none for a local build of one not installed here. */
  plugin?: string;
  config: LoadedPluginConfig;
  /**
   * Whose part it is, by its manifest's `extends`: `core`, or the remote of the installed plugin
   * it extends. Its apps sit with core's, or right after that plugin's.
   */
  extends?: string;
}
