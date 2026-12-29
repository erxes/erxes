import {
  AgentConversationKey,
  type AssistantAttachment,
  type AssistantMention,
  AssistantProvider,
  IntegrationKey,
  PluginName,
} from '@erxes/core-contract';
import { stored } from 'erxes-ui';
import { atom } from 'jotai';
import { z } from 'zod';

/** A plugin's agent and what its conversation is about, as `assistant.send` names them. */
export const ChatAgentRef = z.object({
  plugin: PluginName,
  agentKey: IntegrationKey,
  instance: AgentConversationKey,
});

export type ChatAgentRef = z.infer<typeof ChatAgentRef>;

/**
 * A tab: its thread once it has one, and who a blank one talks to: a plugin's agent, an AI
 * employee (`actsAs`, its team member id), or with neither the assistant.
 */
const AssistantTab = z.object({
  key: z.string(),
  threadId: z.string().nullable(),
  agent: ChatAgentRef.optional(),
  actsAs: z.string().optional(),
});

export type AssistantTab = z.infer<typeof AssistantTab>;

export const ASSISTANT_WIDTH = { default: 440, max: 1200 };

export const assistantOpenState = stored({
  key: 'erxes:assistant:open',
  schema: z.boolean(),
  initial: false,
});

export const assistantTuckedState = atom(false);

export const assistantWidthState = stored({
  key: 'erxes:assistant:width',
  schema: z.number(),
  initial: ASSISTANT_WIDTH.default,
});

export const assistantTabsState = stored({
  key: 'erxes:assistant:tabs',
  schema: z.array(AssistantTab),
  initial: [],
});

export const assistantActiveTabState = stored({
  key: 'erxes:assistant:active-tab',
  schema: z.string().nullable(),
  initial: null,
});

/** The provider and model the member picked; unset parts follow the defaults. */
const PickedModel = z.object({
  provider: AssistantProvider.optional(),
  model: z.string().optional(),
});

export type PickedModel = z.infer<typeof PickedModel>;

export const assistantPickedModelState = stored({
  key: 'erxes:assistant:model',
  schema: PickedModel,
  initial: {},
});

export const blankTab = (): AssistantTab => ({ key: crypto.randomUUID(), threadId: null });

export const assistantWelcomeTabState = atom<string | null>(null);

export interface WelcomeLead {
  label: string;
  ask: string;
}

export const assistantWelcomeLeadState = atom<WelcomeLead | null>(null);

/** Makes a blank chat with the assistant the active tab: the open one, or a new one. */
export const newChatAction = atom(null, (get, set) => {
  set(assistantWelcomeTabState, null);
  set(assistantWelcomeLeadState, null);

  const tabs = get(assistantTabsState);
  const blank = tabs.find((tab) => tab.threadId === null && !tab.agent);

  if (blank) {
    set(assistantActiveTabState, blank.key);

    return;
  }

  const tab = blankTab();

  set(assistantTabsState, [...tabs, tab]);
  set(assistantActiveTabState, tab.key);
});

export const openThreadAction = atom(null, (get, set, threadId: string) => {
  const tabs = get(assistantTabsState);
  const open = tabs.find((tab) => tab.threadId === threadId);

  if (open) {
    set(assistantActiveTabState, open.key);

    return;
  }

  const tab = { key: crypto.randomUUID(), threadId };

  set(assistantTabsState, [...tabs, tab]);
  set(assistantActiveTabState, tab.key);
});

const sameAgent = (a: ChatAgentRef, b: ChatAgentRef) =>
  a.plugin === b.plugin && a.agentKey === b.agentKey && a.instance === b.instance;

/** Makes a blank chat with a plugin's agent about one thing the active tab: the open one, or a new one. */
export const openAgentAction = atom(null, (get, set, agent: ChatAgentRef) => {
  const tabs = get(assistantTabsState);

  const open = tabs.find(
    (tab) => tab.threadId === null && tab.agent && sameAgent(tab.agent, agent),
  );

  if (open) {
    set(assistantActiveTabState, open.key);

    return;
  }

  const tab = { ...blankTab(), agent };

  set(assistantTabsState, [...tabs, tab]);
  set(assistantActiveTabState, tab.key);
});

export const assistantUnreadState = atom(false);

/** What a member asks from outside a chat: any blank one with the assistant sends it, or the one named. */
export interface AskedMessage {
  text: string;
  mentions?: AssistantMention[];
  files?: AssistantAttachment[];
  /** The key of the one tab that may send it. */
  tab?: string;
}

/** A question asked from elsewhere (the top bar search, Home), for a new chat to send. */
export const assistantAskState = atom<AskedMessage | null>(null);

/** The asked question, cleared as it is read, so only one chat sends it. */
export const takeAskAction = atom(null, (get, set) => {
  const ask = get(assistantAskState);

  set(assistantAskState, null);

  return ask;
});

/** Where a chat's box is: in Today's tile, or in the side panel or a page of its own. */
export type ComposerPlace = 'chat' | 'tile';

let composerFocusWanted: ComposerPlace | null = null;

/** The next box to open there takes the cursor; the other place's box leaves it alone. */
export const wantComposerFocus = (place: ComposerPlace = 'chat') => {
  composerFocusWanted = place;
};

export const takeComposerFocus = (place: ComposerPlace) => {
  if (composerFocusWanted !== place) return false;

  composerFocusWanted = null;

  return true;
};

const wide = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(min-width: 768px)').matches;

export const welcomeChatAction = atom(null, (get, set, lead: WelcomeLead | null) => {
  set(newChatAction);
  set(assistantWelcomeTabState, get(assistantActiveTabState));
  set(assistantWelcomeLeadState, lead);

  if (wide()) wantComposerFocus();

  set(assistantOpenState, true);
});
