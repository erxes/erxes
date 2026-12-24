import type { Models } from '@earendil-works/pi-ai';
import type {
  AgentChange,
  EntryRecord,
  Extension,
  HarnessSettings,
} from '@earendil-works/pi-durable';
import { modelsFor } from '~/modules/assistant/providers';

/** One conversation of an agent: its organisation, and the key the agent names it by, such as a thread id. */
export interface AgentScope {
  orgId: string;
  key: string;
}

export type UsedBy =
  | { source: 'assistant'; userId: string }
  | { source: 'agent'; agentId: string; userId: string | null }
  | { source: 'plugin_agent'; plugin: string; agentKey: string; userId: string | null };

/** Who the tokens count for: the same for the whole conversation, or asked at each reply. */
export type UsedByNow = UsedBy | (() => Promise<UsedBy>);

export const usedByNow = (usedBy: UsedByNow) => (typeof usedBy === 'function' ? usedBy() : usedBy);

/** What one conversation's Harness runs with. */
interface AgentSetup {
  models: Models;
  extensions: [Extension, ...Extension[]];
  usedBy: UsedByNow;
  settings?: HarnessSettings;
  /** The root conversation's agent when the conversation is new. */
  agent?: AgentChange;
  shouldReopen?: () => Promise<boolean>;
}

/** What a read-only view opens with: no models or tools, so it needs no agent's setup. */
export const READ_ONLY_SETUP: Omit<AgentSetup, 'usedBy' | 'extensions'> & { extensions: [] } = {
  models: modelsFor([]),
  extensions: [],
};

/**
 * An agent core runs on pi-durable. Its name prefixes its storages (`<name>:<key>`). `setup` runs
 * whenever a server opens one of its conversations, so the owner, keys and tools are read fresh.
 */
export interface Agent {
  name: string;
  setup(scope: AgentScope): Promise<AgentSetup>;
}

const MADE_PREFIX = 'agent.';

/** The name an agent an admin made runs under: `agent.<id>`. */
export const madeAgentName = (id: string) => `${MADE_PREFIX}${id}`;

/** The id of an agent an admin made, from its name; null for a registered agent's. */
export const madeAgentId = (name: string) =>
  name.startsWith(MADE_PREFIX) ? name.slice(MADE_PREFIX.length) : null;

const PLUGIN_PREFIX = 'plugin.';

/** The name a plugin's agent runs under: `plugin.<plugin>.<key>`; neither part has a dot. */
export const pluginAgentName = (plugin: string, key: string) => `${PLUGIN_PREFIX}${plugin}.${key}`;

/** The plugin and agent key from a plugin agent's name; null for any other agent's. */
export const pluginAgentOf = (name: string) => {
  const [plugin, key, ...rest] = name.startsWith(PLUGIN_PREFIX)
    ? name.slice(PLUGIN_PREFIX.length).split('.')
    : [];

  return plugin && key && !rest.length ? { plugin, key } : null;
};

const assistantParts = (entries: readonly (EntryRecord | undefined)[]) =>
  entries
    .flatMap((entry) => entry?.model ?? [])
    .flatMap((message) => (message.role === 'assistant' ? message.content : []));

const isCommentary = ({ textSignature }: { textSignature?: string }) =>
  textSignature?.includes('"phase":"commentary"') ?? false;

/** What the model said in an answer entry, without the drafts OpenAI marks as commentary. */
export const answerText = (entry: EntryRecord | undefined) => {
  const said = assistantParts([entry]).flatMap((part) => (part.type === 'text' ? [part] : []));
  const final = said.filter((part) => !isCommentary(part));

  return (final.length ? final : said)
    .map(({ text }) => text)
    .join('\n')
    .trim();
};

/** The tool calls the model made in these entries, in order. */
export const toolCallsOf = (entries: readonly EntryRecord[]) =>
  assistantParts(entries).flatMap((part) => (part.type === 'toolCall' ? [part] : []));
