import type { Automation, AutomationDefinition, DataField, TestEvent } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useCan, useSession } from '~/modules/auth/session';
import { startingEventType } from './builder/AppTriggerSettings';
import {
  parseJsonObject,
  synthesizeTriggerPayload,
  synthesizeWebhookPayload,
  triggerIdentity,
} from './testSample';
import type { TestPayload } from './testData';
import { useDataLabel } from './useDataLabel';

const EMPTY_EVENTS: TestEvent[] = [];

const jsonText = (payload: TestPayload) => JSON.stringify(payload, null, 2);

interface PayloadChoice {
  source: string;
  pinned: TestEvent | null;
  text: string | null;
}

const INITIAL_CHOICE: PayloadChoice = { source: 'auto', pinned: null, text: null };

/** The event picked and the edits made, forgotten once the trigger (`scope`) changes. */
const usePayloadChoice = (scope: string) => {
  const [made, setMade] = useState({ scope, choice: INITIAL_CHOICE });

  return [
    made.scope === scope ? made.choice : INITIAL_CHOICE,
    (choice: PayloadChoice) => setMade({ scope, choice }),
  ] as const;
};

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
  currency,
  labelOf,
}: {
  sample: Automation['hookSample'];
  trigger: AutomationDefinition['trigger'];
  selectedEvent: TestEvent | null;
  eventType: string | null;
  triggerFields: readonly DataField[];
  currency: string;
  labelOf: (label: string) => string;
}): TestPayload | null => {
  if (trigger.kind === 'webhook') {
    return sample
      ? { method: 'POST', body: sample.body, query: sample.query }
      : synthesizeWebhookPayload(trigger);
  }

  if (selectedEvent) return selectedEvent.payload;

  return eventType ? synthesizeTriggerPayload(trigger, triggerFields, { currency, labelOf }) : null;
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
  const canViewEvents = useCan()('events.view');
  const { currency } = useSession().organization;
  const webhook = trigger.kind === 'webhook';
  const sample = automation.hookSample;

  const { eventType, scope, savedTriggerKey, draftAppChanged, overrideEvent } = resolveTriggerMeta(
    automation,
    trigger,
    sendDraft,
  );

  const [choice, setChoice] = usePayloadChoice(scope);
  const allowRecent = Boolean(eventType) && canViewEvents && !draftAppChanged;

  const { recentEvents, eventsError, retryEvents } = useRecentTestEvents({
    automationId: automation.id,
    eventType,
    savedTriggerKey,
    overrideEvent,
    enabled: allowRecent,
  });

  const selectedEvent = useMemo(
    () =>
      resolveSelectedEvent(
        allowRecent ? eventType : null,
        choice.source,
        choice.pinned,
        recentEvents,
      ),
    [allowRecent, eventType, choice.source, choice.pinned, recentEvents],
  );

  const pickerEvents = useMemo(
    () =>
      selectedEvent && !recentEvents.some((item) => item.id === selectedEvent.id)
        ? [selectedEvent, ...recentEvents]
        : recentEvents,
    [recentEvents, selectedEvent],
  );

  const defaultPayload = defaultTestPayload({
    sample,
    trigger,
    selectedEvent,
    eventType,
    triggerFields,
    currency,
    labelOf: useDataLabel(),
  });

  const text = choice.text ?? (defaultPayload ? jsonText(defaultPayload) : '');
  const parsed = defaultPayload !== null ? parseJsonObject(text) : null;

  const editText = (next: string) =>
    setChoice(
      choice.source === 'auto'
        ? { source: selectedEvent?.id ?? 'custom', pinned: selectedEvent, text: next }
        : { ...choice, text: next },
    );

  return {
    webhook,
    sample,
    pickerEvents,
    selectedEvent,
    eventsError,
    retryEvents,
    hasPayload: defaultPayload !== null,
    text,
    edited: choice.text !== null,
    parsed,
    selectSource: (source: string) =>
      setChoice({
        source,
        pinned: source === 'custom' ? null : (pickerEvents.find((e) => e.id === source) ?? null),
        text: null,
      }),
    editText,
    editPayload: (next: TestPayload) => editText(jsonText(next)),
    resetText: () => setChoice({ ...choice, text: null }),
  };
};

export type TestPayloadState = ReturnType<typeof useTestPayload>;
