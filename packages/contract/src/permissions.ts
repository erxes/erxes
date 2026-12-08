/**
 * What a member may do, as actions (`contacts.delete`). Roles are named sets
 * of them. Plugins add theirs through their manifest (`hr.leave.approve`).
 * `ownerOnly` actions belong to owners and can't be given to another role.
 */
export const CORE_PERMISSIONS = [
  { action: 'contacts.view', group: 'Contacts', label: 'See customers and companies' },
  { action: 'contacts.create', group: 'Contacts', label: 'Add customers and companies' },
  {
    action: 'contacts.edit',
    group: 'Contacts',
    label: 'Edit, tag and link customers and companies',
  },
  { action: 'contacts.delete', group: 'Contacts', label: 'Delete customers and companies' },
  { action: 'contacts.merge', group: 'Contacts', label: 'Merge duplicates' },
  {
    action: 'contacts.import',
    group: 'Contacts',
    label: 'Import customers and companies from files',
  },
  { action: 'contacts.export', group: 'Contacts', label: 'Export lists to CSV or Excel' },
  { action: 'notes.moderate', group: 'Contacts', label: "Edit and delete other people's notes" },
  { action: 'tags.manage', group: 'Tags', label: 'Create and rename tags' },
  { action: 'tags.delete', group: 'Tags', label: 'Delete tags' },
  {
    action: 'properties.manage',
    group: 'Properties',
    label: 'Manage custom fields, groups and custom objects',
  },
  { action: 'objects.view', group: 'Custom objects', label: 'See custom objects’ records' },
  {
    action: 'objects.edit',
    group: 'Custom objects',
    label: 'Add and change custom objects’ records',
  },
  {
    action: 'objects.delete',
    group: 'Custom objects',
    label: 'Move custom objects’ records to the recycle bin',
  },
  { action: 'files.moderate', group: 'Files', label: "Delete other people's files" },
  { action: 'team.view', group: 'Team', label: 'See team members' },
  { action: 'team.invite', group: 'Team', label: 'Invite team members' },
  {
    action: 'team.manage',
    group: 'Team',
    label: 'Edit members, change roles, reset passwords, disable',
  },
  { action: 'roles.manage', group: 'Team', label: 'Create and edit roles' },
  {
    action: 'structure.manage',
    group: 'Team',
    label: 'Add, change and remove branches and departments, and who is in them',
  },
  {
    action: 'settings.manage',
    group: 'Settings',
    label: 'Change organisation settings (file upload, …)',
  },
  {
    action: 'exchange_rates.manage',
    group: 'Settings',
    label: 'Add, change and delete exchange rates',
  },
  {
    action: 'portals.manage',
    group: 'Settings',
    label: 'Add portals, set how customers sign in to them and make their portal keys',
  },
  { action: 'audit.view', group: 'Security', label: 'See and export the audit log' },
  {
    action: 'events.view',
    group: 'Security',
    label: 'See the event stream and retry failed events',
  },
  { action: 'webhooks.manage', group: 'Integrations', label: 'Manage webhooks' },
  {
    action: 'api_keys.create',
    group: 'Integrations',
    label: 'Create API keys that act as themselves',
  },
  {
    action: 'api_keys.manage',
    group: 'Integrations',
    label: "See and revoke everyone's API keys",
  },
  {
    action: 'banks.view',
    group: 'Banks',
    label: "See the organisation's bank accounts, balances and statements",
  },
  {
    action: 'banks.transfer',
    group: 'Banks',
    label: "Send money from the organisation's bank accounts",
  },
  {
    action: 'integrations.manage',
    group: 'Integrations',
    label: 'Set up, turn on or off and remove integrations (eBarimt)',
  },
  {
    action: 'payments.manage',
    group: 'Payments',
    label: 'Connect payment gateways and see invoices',
  },
  { action: 'payments.refund', group: 'Payments', label: 'Refund payments' },
  {
    action: 'loyalty.view',
    group: 'Loyalty',
    label: 'See loyalty programmes, and customers’ and companies’ points',
  },
  { action: 'loyalty.adjust', group: 'Loyalty', label: 'Correct points by hand and set tiers' },
  {
    action: 'loyalty.manage',
    group: 'Loyalty',
    label: 'Add, change and archive loyalty programmes',
  },
  {
    action: 'products.manage',
    group: 'Products',
    label: 'Add, edit and archive products and categories',
  },
  { action: 'assistant.chat', group: 'Assistant', label: 'Chat with the assistant' },
  {
    action: 'assistant.manage',
    group: 'Assistant',
    label: "Set up the assistant's model, code mode and AI employees",
  },
  {
    action: 'broadcasts.view',
    group: 'Broadcasts',
    label: 'See broadcasts, who got them and suppressed addresses',
  },
  {
    action: 'broadcasts.manage',
    group: 'Broadcasts',
    label: 'Write, test and delete broadcasts; suppress addresses',
  },
  {
    action: 'broadcasts.send',
    group: 'Broadcasts',
    label: 'Send, schedule, pause and cancel broadcasts',
  },
  { action: 'automations.view', group: 'Automations', label: 'See automations and their runs' },
  {
    action: 'automations.manage',
    group: 'Automations',
    label: 'Create, change and turn automations on or off',
  },
  {
    action: 'audit.retention',
    group: 'Security',
    label: 'Change how long the audit log is kept',
    ownerOnly: true,
  },
  {
    action: 'audit.stream',
    group: 'Security',
    label: 'Stream the audit log to a log service',
    ownerOnly: true,
  },
  {
    action: 'support.manage',
    group: 'Security',
    label: 'Let erxes support in, and see and end their visits',
    ownerOnly: true,
  },
  {
    action: 'plugins.manage',
    group: 'Plugins',
    label: 'Install, uninstall and approve plugins',
    ownerOnly: true,
  },
  {
    action: 'trash.purge',
    group: 'Contacts',
    label: 'Delete from the recycle bin for good',
    ownerOnly: true,
  },
] as const satisfies readonly {
  action: string;
  group: string;
  label: string;
  ownerOnly?: boolean;
}[];

export type CorePermission = (typeof CORE_PERMISSIONS)[number]['action'];

/**
 * The first word of core's actions (`team`, `payments`, …): no plugin is named one, since a
 * plugin's permissions start with its name and would read as core's.
 */
export const CORE_PERMISSION_AREAS: ReadonlySet<string> = new Set(
  CORE_PERMISSIONS.map(({ action }) => action.slice(0, action.indexOf('.'))),
);

/** Owner-only core actions: never granted to another role. */
export const OWNER_ONLY_PERMISSIONS: readonly string[] = CORE_PERMISSIONS.filter(
  (permission) => 'ownerOnly' in permission && permission.ownerOnly,
).map((permission) => permission.action);
