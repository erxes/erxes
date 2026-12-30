import type { Automation, TestEvent } from '@erxes/core-contract';
import { IconAlertTriangle, IconRotate } from '@tabler/icons-react';
import { Alert, Button, Label, RelativeDateDisplay, Select, Textarea, useFormat } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { describeTestEvent } from './testSample';
import type { TestPayloadState } from './useTestPayload';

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
