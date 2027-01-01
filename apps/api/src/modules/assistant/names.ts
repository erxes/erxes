/** The assistant's agent name; `./agent` registers it under this name. */
export const ASSISTANT_AGENT = 'assistant';

export const MEMBER_ENTRY = 'assistant.user';

/** A message a plugin posted in a member's chat: `{ postedBy: { plugin }, parts, sent }`. */
export const PLUGIN_ENTRY = 'assistant.plugin';

export const MENTION_QUEUE = 'assistant.mention';

export const WORK_QUEUE = 'assistant.work';

export const WAKE_QUEUE = 'assistant.wake';

export const ESCALATION_QUEUE = 'assistant.escalation';
