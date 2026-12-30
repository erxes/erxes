import { ActionField, type ActionInfo } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import { inOrder } from '~/lib/sequence';
import { type Connections, INTEGRATION_ACTIONS } from '~/modules/integrations/actions';
import { appOf } from '~/modules/integrations/apps';
import { AUTOMATION_ACTIONS } from './automations';
import type { ActionChoices, CoreAction } from './context';
import { LEAD_ACTIONS } from './leads';
import { LOYALTY_ACTIONS } from './loyalty';
import { MESSAGE_ACTIONS } from './messages';
import type { ActionPlugin } from './plugin';
import { RECORD_ACTIONS } from './records';
import { REPLY_ACTIONS } from './reply';

const CORE_ACTIONS: CoreAction[] = [
  ...RECORD_ACTIONS,
  ...MESSAGE_ACTIONS,
  ...LEAD_ACTIONS,
  ...AUTOMATION_ACTIONS,
  ...REPLY_ACTIONS,
  ...LOYALTY_ACTIONS,
  ...INTEGRATION_ACTIONS,
];

/** Core's action of this type, its integrations' included. */
export const coreAction = (type: string) => CORE_ACTIONS.find((action) => action.type === type);

/** The options core's actions read from the organisation for their inputs, by action type. */
type Choices = Map<string, Record<string, ActionChoices>>;

/** Each core action's `choices`, read now, one after another on the caller's transaction. */
export const coreChoices = async (client: Db) => {
  const read: Choices = new Map();

  await inOrder(CORE_ACTIONS, async ({ type, choices }) => {
    if (choices) read.set(type, await choices(client));
  });

  return read;
};

const coreInfo = (action: CoreAction, connections: Connections, choices: Choices): ActionInfo => {
  const connected = action.integration ? (connections.get(action.integration.key) ?? []) : [];
  const chosen = choices.get(action.type) ?? {};

  return {
    type: action.type,
    label: action.label,
    description: action.description,
    source: 'core',
    integration: action.integration?.key ?? null,
    integrationName: action.integration?.name ?? null,
    subject: action.subject,
    fields: action.fields.map(({ displayText: _displayText, ...field }) => {
      if (field.type === 'connection') return { ...field, options: connected };

      const options = chosen[field.key];

      return options ? { ...field, options } : field;
    }),
    outputs: action.outputs ?? [],
  };
};

const pluginInfos = (plugin: ActionPlugin): ActionInfo[] => {
  const integrations = plugin.manifest?.integrations ?? [];

  return (plugin.manifest?.actions ?? []).map((action) => ({
    type: action.type,
    label: action.label,
    description: action.description ?? null,
    source: plugin.name,
    integration: action.integration ? `${plugin.name}.${action.integration}` : null,
    integrationName:
      integrations.find((integration) => integration.key === action.integration)?.name ?? null,
    subject: action.subject ?? null,
    // Checked against the contract when the plugin registered.
    fields: action.fields.map((field) => ActionField.parse(field)),
    outputs: action.outputs ?? [],
  }));
};

/**
 * Core's actions: every app's, as with app triggers, so a step can connect the app from its
 * connection picker; other integrations' once connected here (`connections`, with each one's
 * active connections), and the options the organisation's records give their inputs
 * (`choices`). Then those of the installed plugins (from their manifests).
 */
export const actionCatalog = (
  installed: ActionPlugin[],
  connections: Connections,
  choices: Choices,
): ActionInfo[] => [
  ...CORE_ACTIONS.filter(
    (action) =>
      !action.integration ||
      appOf(action.integration.key) !== null ||
      connections.has(action.integration.key),
  ).map((action) => coreInfo(action, connections, choices)),
  ...installed.flatMap(pluginInfos),
];
