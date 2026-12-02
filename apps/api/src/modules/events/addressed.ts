import { BOT_NOTIFICATION_EVENT } from '@erxes/core-contract';

/** Events for one plugin alone, named in their payload's `plugin`: never sent to webhooks. */
export const isAddressed = (type: string) =>
  type.startsWith('core.agent.') ||
  type.startsWith('core.plugin_agent.') ||
  type === BOT_NOTIFICATION_EVENT;
