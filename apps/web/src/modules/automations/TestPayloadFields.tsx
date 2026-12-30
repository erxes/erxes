import type { Automation, AutomationDefinition, DataField, TestEvent } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconAlertTriangle, IconRotate } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Label, RelativeDateDisplay, Select, Textarea, useFormat } from 'erxes-ui';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { startingEventType } from './builder/AppTriggerSettings';
import {
  describeTestEvent,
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

  const baseRecentQuery = orpc.automations.testEvents.queryOptions({
    input: { id: automation.id, ...(overrideEvent ? { event: overrideEvent } : {}), limit: 10 },
  });

  const recentQuery = useQuery({
    ...baseRecentQuery,
    // Include saved trigger identity so live trigger changes refetch without reusing stale events.
    queryKey: [...baseRecentQuery.queryKey, savedTriggerKey],
    enabled: Boolean(eventType) && canViewEvents && !draftAppChanged,
  });

  const recentEvents = useMemo(
    () =>
      eventType && !draftAppChanged
        ? (recentQuery.data?.data ?? EMPTY_EVENTS).filter((item) => item.type === eventType)
        : EMPTY_EVENTS,
    [draftAppChanged, eventType, recentQuery.data?.data],
  );

  const inScope = choice.scope === scope;
  const activeSource = inScope ? choice.source : 'auto';
  const activePinned = inScope ? choice.pinned : null;
  const activeText = inScope ? choice.text : null;

  const selectedEvent = useMemo(
    () => resolveSelectedEvent(eventType, activeSource, activePinned, recentEvents),
    [eventType, activeSource, activePinned, recentEvents],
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
    eventsError: !draftAppChanged && recentQuery.isError ? messageOf(recentQuery.error) : null,
    retryEvents: () => void recentQuery.refetch(),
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

const SampleLine = ({ sample }: { sample: Automation['hookSample'] }) => {
  const { t } = useTranslation('automations');

  return (
    <p className="text-xs text-muted-foreground">
      {sample ? (
        <>
          {t('test-with-sample', 'With the sample call from')}{' '}
          <RelativeDateDisplay value={sample.at}>
            <RelativeDateDisplay.Value value={sample.at} />
          </RelativeDateDisplay>
        </>
      ) : (
        t(
          'test-sample-hint',
          'No sample call saved yet — edit the JSON request below to run a test.',
        )
      )}
    </p>
  );
};

const EventPicker = ({
  events,
  value,
  onChange,
}: {
  events: TestEvent[];
  value: string;
  onChange: (next: string) => void;
}) => {
  const { t } = useTranslation('automations');
  const { relative } = useFormat();
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t('test-event', 'Recent event')}</Label>
      <Select value={value} onValueChange={(next) => next && onChange(next)}>
        <Select.Trigger id={id} className="w-full">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {events.map((event) => (
            <Select.Item key={event.id} value={event.id}>
              {describeTestEvent(event, relative)}
            </Select.Item>
          ))}
          <Select.Item value="custom">{t('test-event-custom', 'Custom sample')}</Select.Item>
        </Select.Content>
      </Select>
    </div>
  );
};

export const TestPayloadFields = ({ state }: { state: TestPayloadState }) => {
  const { t } = useTranslation('automations');
  const id = useId();
  const error = state.parsed && !state.parsed.ok ? state.parsed.error : null;

  return (
    <>
      {state.webhook && <SampleLine sample={state.sample} />}
      {state.eventsError && (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <Alert.Title>{t('test-events-error', 'Could not load recent events')}</Alert.Title>
          <Alert.Description>
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words">{state.eventsError}</span>
              <Button type="button" variant="outline" size="sm" onClick={state.retryEvents}>
                {t('test-events-retry', 'Retry')}
              </Button>
            </div>
          </Alert.Description>
        </Alert>
      )}
      {state.eventType && state.pickerEvents.length > 0 && (
        <EventPicker
          events={state.pickerEvents}
          value={state.selectedEvent?.id ?? 'custom'}
          onChange={state.selectSource}
        />
      )}
      {state.hasPayload && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={id}>
              {state.webhook
                ? t('test-webhook-payload', 'Webhook request (JSON)')
                : t('test-payload', 'Event payload (JSON)')}
            </Label>
            {state.edited && (
              <Button type="button" variant="ghost" size="sm" onClick={state.resetText}>
                <IconRotate className="size-3.5" />
                {t('test-reset', 'Reset')}
              </Button>
            )}
          </div>
          <Textarea
            id={id}
            rows={6}
            spellCheck={false}
            value={state.text}
            onChange={(event) => state.editText(event.target.value)}
          />
          {error && (
            <p className="text-xs text-destructive-text">
              {t('test-payload-invalid', 'Invalid JSON object')}: {error}
            </p>
          )}
        </div>
      )}
    </>
  );
};
