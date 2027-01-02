/** The assistant's value lists, kept as `./enums` is: one `as const` array each, no imports. */

export const ASSISTANT_PROVIDERS = [
  'openai',
  'anthropic',
  'openrouter',
  'kimi',
  'kimi-code',
  'grok',
  'erxes',
] as const;

export const ASSISTANT_THINKING_LEVELS = [
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const;

export const ASSISTANT_THINKING_KINDS = ['effort', 'toggle', 'budget', 'fixed', 'none'] as const;

export const ASSISTANT_PLAN_STATUSES = [
  'pending',
  'in_progress',
  'done',
  'failed',
  'skipped',
] as const;

export const ASSISTANT_THREAD_PURPOSES = ['member-welcome'] as const;

export const ASSISTANT_RECORD_TYPES = [
  'customer',
  'company',
  'member',
  'product',
  'automation',
] as const;

export const ASSISTANT_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export const ASSISTANT_DOCUMENT_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

export const ASSISTANT_DOCUMENT_FORMATS = ['pdf', 'docx', 'xlsx'] as const;

export const ASSISTANT_TEXT_TYPES = [
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
] as const;

/**
 * What a file the assistant made holds. A `report` is written in the assistant's interface
 * components and drawn by the panel; `html` is a report as chats before that hold it.
 */
export const ASSISTANT_ARTIFACT_FORMATS = ['report', 'html', 'csv', 'markdown'] as const;

/** The formats the assistant writes now: every one but `html`. */
export const ASSISTANT_WRITTEN_FORMATS = ['report', 'csv', 'markdown'] as const;

export const ASSISTANT_PAGE_ACTION_KINDS = ['open', 'point', 'fill', 'tour'] as const;

export const ASSISTANT_TOUR_ADVANCES = ['next', 'click'] as const;

export const ASSISTANT_PROGRAM_FAILURES = ['TIMEOUT', 'OUT_OF_MEMORY', 'PROGRAM_ERROR'] as const;

export const ASSISTANT_AVATAR_BODIES = [
  'circle',
  'pebble',
  'squircle',
  'capsule',
  'triangle',
  'hexagon',
  'cloud',
  'drop',
] as const;

export const ASSISTANT_AVATAR_COLORS = [
  'ink',
  'brown',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'violet',
  'pink',
  'grey',
] as const;

export const ASSISTANT_AVATAR_EXPRESSIONS = [
  'neutral',
  'attentive',
  'surprised',
  'excited',
  'happy',
  'laughing',
  'angry',
  'sad',
  'scared',
  'wary',
  'confused',
  'curious',
  'proud',
  'shy',
  'bored',
  'sleepy',
] as const;

/** Whose chats a list of a member's threads holds: the assistant's own, or AI employees'. */
export const ASSISTANT_THREAD_SCOPES = ['personal', 'employee', 'all'] as const;

/** What the assistant does with an AI employee's workflow. */
export const SCHEDULE_TASK_ACTIONS = [
  'create',
  'update',
  'pause',
  'resume',
  'remove',
  'run_now',
] as const;

/** What can start an AI employee's workflow, as the assistant's tools name it. */
export const AI_WORKFLOW_TRIGGERS = [
  'schedule',
  'event',
  'app',
  'date',
  'webhook',
  'manual',
] as const;

export const ASSISTANT_WORK_STATUSES = [
  'working',
  'needs_you',
  'blocked',
  'done',
  'partial',
  'stopped',
] as const;

export const ASSISTANT_WORK_OUTCOMES = ['done', 'partly', 'not_done'] as const;

export const ASSISTANT_WORK_OPEN = ['working', 'needs_you'] as const;

/** Why a change of an agent's waits for a person: it leaves erxes, or nothing takes it back. */
export const ASSISTANT_CHANGE_EFFECTS = ['outside', 'permanent'] as const;

/** `always`: also the next ones of its kind, without asking. */
export const ASSISTANT_CHANGE_DECISIONS = ['approve', 'always', 'decline'] as const;

/** `approved`: about to run. `undone`: the member took it back. */
export const ASSISTANT_CHANGE_STATUSES = [
  'waiting',
  'approved',
  'declined',
  'done',
  'failed',
  'undone',
] as const;

/** How a delegated task's temporary sub-agent stands. */
export const ASSISTANT_SUBAGENT_STATUSES = ['working', 'done', 'failed'] as const;

export const AGENT_ESCALATION_STATUSES = ['open', 'shared', 'declined', 'expired'] as const;

/** The templates an agent can start from (Settings › AI agents). */
export const AGENT_TEMPLATES = ['shop', 'hotel', 'tours', 'support'] as const;

/** The tools of an agent's calls its run log lists. */
export const AGENT_API_TOOLS = ['searchApi', 'callApi'] as const;

/** How an agent's run stands: still running, answered, or ended without an answer. */
export const AGENT_RUN_STATUSES = ['running', 'done', 'failed'] as const;

/** Who a plugin's agent talks with: the organisation's customers, or its team. */
export const AGENT_AUDIENCES = ['team', 'customer'] as const;

/** A message sent while a run works: joins that run after its tool round, or waits for the next. */
export const AGENT_WHEN_BUSY = ['steer', 'followUp'] as const;

export const AI_USAGE_SOURCES = ['assistant', 'agent', 'plugin_agent'] as const;

export const MEMORY_OWNER_KINDS = ['member', 'agent', 'plugin_agent'] as const;

export const MEMORY_SOURCES = ['agent', 'member'] as const;

export const SKILL_OWNER_KINDS = ['org', 'member', 'agent', 'plugin_agent'] as const;

export const SKILL_AUTHORS = ['agent', 'member'] as const;

export const SKILL_SCOPES = ['member', 'org'] as const;

export const ENTRY_ORDERS = ['ascending', 'descending'] as const;
