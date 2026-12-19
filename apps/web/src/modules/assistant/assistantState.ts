import {
  AgentConversationKey,
  AssistantProvider,
  AssistantThinkingLevel,
  IntegrationKey,
  PluginName,
} from '@erxes/core-contract';
import { stored } from 'erxes-ui';
import { atom } from 'jotai';
import { z } from 'zod';
import type { ComposerMessage } from './Composer';

/** A plugin's agent and what its conversation is about, as `assistant.send` names them. */
export const ChatAgentRef = z.object({
  plugin: PluginName,
  agentKey: IntegrationKey,
  instance: AgentConversationKey,
});

export type ChatAgentRef = z.infer<typeof ChatAgentRef>;

/** A tab: its thread once it has one, and the agent a blank one talks to (none: the assistant). */
const AssistantTab = z.object({
  key: z.string(),
  threadId: z.string().nullable(),
  agent: ChatAgentRef.optional(),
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

/** The provider, model and thinking level the member picked; unset parts follow the defaults. */
const PickedModel = z.object({
  provider: AssistantProvider.optional(),
  model: z.string().optional(),
  thinkingLevel: AssistantThinkingLevel.optional(),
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
export const newChatAction = atom(null, (get, set, fresh = false) => {
  set(assistantWelcomeTabState, null);
  set(assistantWelcomeLeadState, null);

  const tabs = get(assistantTabsState);
  const blank = tabs.find((tab) => tab.threadId === null && !tab.agent);

  if (blank && !fresh) {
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

/** The next blank chat sends this search query or complete home message once. */
export const assistantAskState = atom<string | ComposerMessage | null>(null);

/** The asked question, cleared as it is read, so only one chat sends it. */
export const takeAskAction = atom(null, (get, set) => {
  const ask = get(assistantAskState);

  set(assistantAskState, null);

  return ask;
});

let composerFocusWanted = false;

export const wantComposerFocus = () => {
  composerFocusWanted = true;
};

export const takeComposerFocus = () => {
  const wanted = composerFocusWanted;

  composerFocusWanted = false;

  return wanted;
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
