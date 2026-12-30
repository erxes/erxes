import type { Automation, AutomationDefinition, DataField, TestEvent } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconRotate } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Label, RelativeDateDisplay, Select, Textarea, useFormat } from 'erxes-ui';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { startingEventType } from './builder/AppTriggerSettings';
import {
  describeTestEvent,
  parseJsonObject,
  synthesizeTriggerPayload,
  synthesizeWebhookPayload,
} from './testSample';

const EMPTY_EVENTS: TestEvent[] = [];

export const useTestPayload = ({
  automation,
  trigger,
  sendDraft,
  triggerFields,
}: {
  automation: Automation;
  trigger: AutomationDefinition['trigger'];
  sendDraft: boolean;
  triggerFields: readonly DataField[];
}) => {
  const [choice, setChoice] = useState<{ scope: string; source: string; text: string | null }>({
    scope: '',
    source: 'auto',
    text: null,
  });

  const webhook = trigger.kind === 'webhook';
  const sample = automation.hookSample;
  const eventType = startingEventType(trigger);
  const savedEventType = startingEventType(automation.definition.trigger);

  const recentQuery = useQuery({
    ...orpc.automations.testEvents.queryOptions({
      input: {
        id: automation.id,
        ...(sendDraft && eventType && eventType !== savedEventType ? { event: eventType } : {}),
        limit: 10,
      },
    }),
    enabled: Boolean(eventType),
  });

  const recentEvents = recentQuery.data?.data ?? EMPTY_EVENTS;
  const scope = `${trigger.kind}:${eventType ?? ''}:${sample?.at ?? ''}`;
  const active = choice.scope === scope ? choice : { scope, source: 'auto', text: null };

  const selectedEvent = useMemo(() => {
    if (!eventType || active.source === 'custom') return null;

    if (active.source === 'auto') return recentEvents[0] ?? null;

    return recentEvents.find((item) => item.id === active.source) ?? recentEvents[0] ?? null;
  }, [eventType, active.source, recentEvents]);

  const defaultPayload = useMemo(() => {
    if (webhook) {
      return sample
        ? { method: 'POST', body: sample.body, query: sample.query }
        : synthesizeWebhookPayload(trigger);
    }

    if (selectedEvent) return selectedEvent.payload;

    if (eventType) return synthesizeTriggerPayload(trigger, triggerFields);

    return null;
  }, [webhook, sample, trigger, selectedEvent, eventType, triggerFields]);

  const text = active.text ?? (defaultPayload ? JSON.stringify(defaultPayload, null, 2) : '');
  const parsed = defaultPayload !== null ? parseJsonObject(text) : null;

  return {
    webhook,
    sample,
    eventType,
    recentEvents,
    selectedEvent,
    hasPayload: defaultPayload !== null,
    text,
    edited: active.text !== null,
    parsed,
    selectSource: (source: string) => setChoice({ scope, source, text: null }),
    editText: (next: string) => setChoice({ scope, source: active.source, text: next }),
    resetText: () => setChoice({ scope, source: active.source, text: null }),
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
      {state.eventType && state.recentEvents.length > 0 && (
        <EventPicker
          events={state.recentEvents}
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
