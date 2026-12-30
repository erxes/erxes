import type { Automation, AutomationDefinition, DataField, TestEvent } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useCan } from '~/modules/auth/session';
import { startingEventType } from './builder/AppTriggerSettings';
import {
  parseJsonObject,
  synthesizeTriggerPayload,
  synthesizeWebhookPayload,
  triggerIdentity,
} from './testSample';

const EMPTY_EVENTS: TestEvent[] = [];

interface PayloadChoice {
  scope: string;
  source: string;
  pinned: TestEvent | null;
  text: string | null;
}

const INITIAL_CHOICE: PayloadChoice = { scope: '', source: 'auto', pinned: null, text: null };

interface UseTestPayloadProps {
  automation: Automation;
  trigger: AutomationDefinition['trigger'];
  sendDraft: boolean;
  triggerFields: readonly DataField[];
}

const resolveTriggerMeta = (
  automation: Automation,
  trigger: AutomationDefinition['trigger'],
  sendDraft: boolean,
) => {
  const eventType = startingEventType(trigger);
  const triggerKey = triggerIdentity(trigger);
  const savedTriggerKey = triggerIdentity(automation.definition.trigger);
  const draftDiffers = sendDraft && triggerKey !== savedTriggerKey;
  const draftAppChanged = draftDiffers && trigger.kind === 'app';

  const overrideEvent =
    draftDiffers && trigger.kind === 'event' && eventType ? eventType : undefined;

  return {
    eventType,
    scope: `${triggerKey}:${automation.hookSample?.at ?? ''}`,
    savedTriggerKey,
    draftAppChanged,
    overrideEvent,
  };
};

const resolveSelectedEvent = (
  eventType: string | null,
  source: string,
  pinned: TestEvent | null,
  recentEvents: TestEvent[],
) => {
  if (!eventType || source === 'custom') return null;

  if (source === 'auto') return recentEvents[0] ?? null;

  return recentEvents.find((item) => item.id === source) ?? pinned;
};

const defaultTestPayload = ({
  sample,
  trigger,
  selectedEvent,
  eventType,
  triggerFields,
}: {
  sample: Automation['hookSample'];
  trigger: AutomationDefinition['trigger'];
  selectedEvent: TestEvent | null;
  eventType: string | null;
  triggerFields: readonly DataField[];
}) => {
  if (trigger.kind === 'webhook') {
    return sample
      ? { method: 'POST', body: sample.body, query: sample.query }
      : synthesizeWebhookPayload(trigger);
  }

  if (selectedEvent) return selectedEvent.payload;

  return eventType ? synthesizeTriggerPayload(trigger, triggerFields) : null;
};

const useRecentTestEvents = ({
  automationId,
  eventType,
  savedTriggerKey,
  overrideEvent,
  enabled,
}: {
  automationId: string;
  eventType: string | null;
  savedTriggerKey: string;
  overrideEvent: string | undefined;
  enabled: boolean;
}) => {
  const baseRecentQuery = orpc.automations.testEvents.queryOptions({
    input: { id: automationId, ...(overrideEvent ? { event: overrideEvent } : {}), limit: 10 },
  });

  const recentQuery = useQuery({
    ...baseRecentQuery,
    // Include saved trigger identity so live trigger changes refetch without reusing stale events.
    queryKey: [...baseRecentQuery.queryKey, savedTriggerKey],
    enabled,
  });

  const recentEvents = useMemo(
    () =>
      enabled && eventType
        ? (recentQuery.data?.data ?? EMPTY_EVENTS).filter((item) => item.type === eventType)
        : EMPTY_EVENTS,
    [enabled, eventType, recentQuery.data?.data],
  );

  return {
    recentEvents,
    eventsError: enabled && recentQuery.isError ? messageOf(recentQuery.error) : null,
    retryEvents: () => void recentQuery.refetch(),
  };
};

export const useTestPayload = ({
  automation,
  trigger,
  sendDraft,
  triggerFields,
}: UseTestPayloadProps) => {
  const [choice, setChoice] = useState<PayloadChoice>(INITIAL_CHOICE);
  const canViewEvents = useCan()('events.view');
  const webhook = trigger.kind === 'webhook';
  const sample = automation.hookSample;

  const { eventType, scope, savedTriggerKey, draftAppChanged, overrideEvent } = resolveTriggerMeta(
    automation,
    trigger,
    sendDraft,
  );

  const allowRecent = Boolean(eventType) && canViewEvents && !draftAppChanged;

  const { recentEvents, eventsError, retryEvents } = useRecentTestEvents({
    automationId: automation.id,
    eventType,
    savedTriggerKey,
    overrideEvent,
    enabled: allowRecent,
  });

  const inScope = choice.scope === scope;
  const activeSource = inScope ? choice.source : 'auto';
  const activePinned = inScope ? choice.pinned : null;
  const activeText = inScope ? choice.text : null;

  const selectedEvent = useMemo(
    () =>
      resolveSelectedEvent(
        allowRecent ? eventType : null,
        activeSource,
        activePinned,
        recentEvents,
      ),
    [allowRecent, eventType, activeSource, activePinned, recentEvents],
  );

  const pickerEvents = useMemo(
    () =>
      selectedEvent && !recentEvents.some((item) => item.id === selectedEvent.id)
        ? [selectedEvent, ...recentEvents]
        : recentEvents,
    [recentEvents, selectedEvent],
  );

  const defaultPayload = useMemo(
    () => defaultTestPayload({ sample, trigger, selectedEvent, eventType, triggerFields }),
    [sample, trigger, selectedEvent, eventType, triggerFields],
  );

  const text = activeText ?? (defaultPayload ? JSON.stringify(defaultPayload, null, 2) : '');
  const parsed = defaultPayload !== null ? parseJsonObject(text) : null;

  return {
    webhook,
    sample,
    eventType,
    pickerEvents,
    selectedEvent,
    eventsError,
    retryEvents,
    hasPayload: defaultPayload !== null,
    text,
    edited: activeText !== null,
    parsed,
    selectSource: (source: string) =>
      setChoice({
        scope,
        source,
        pinned: source === 'custom' ? null : (pickerEvents.find((e) => e.id === source) ?? null),
        text: null,
      }),
    editText: (next: string) =>
      setChoice({
        scope,
        source: activeSource === 'auto' ? (selectedEvent?.id ?? 'custom') : activeSource,
        pinned: activeSource === 'auto' ? selectedEvent : activePinned,
        text: next,
      }),
    resetText: () => setChoice({ scope, source: activeSource, pinned: activePinned, text: null }),
  };
};

export type TestPayloadState = ReturnType<typeof useTestPayload>;
