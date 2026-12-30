import type { Automation, AutomationDefinition, TestEvent } from '@erxes/core-contract';
import {
  IconAlertTriangle,
  IconCode,
  IconForms,
  IconPencil,
  IconRotate,
} from '@tabler/icons-react';
import { Alert, Button, Label, RelativeDateDisplay, Select, Textarea, useFormat } from 'erxes-ui';
import { useContext, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BuilderContext } from './builder/BuilderContext';
import { eventDataFields } from './builder/flowChecks';
import { isObject } from './builder/jsonModel';
import type { FieldInfo } from './builder/useAutomationFields';
import {
  describeTestEvent,
  hasValue,
  splitFields,
  testFields,
  type TestPayload,
  usedPaths,
} from './testData';
import { TestDataForm } from './TestDataForm';
import { TestDataSummary } from './TestDataSummary';
import { useDataLabel } from './useDataLabel';
import type { TestPayloadState } from './useTestPayload';

type View = 'summary' | 'form' | 'json';

const SampleLine = ({ sample }: { sample: Automation['hookSample'] }) => {
  const { t } = useTranslation('automations');

  return sample ? (
    <>
      {t('test-with-sample', 'With the sample call from')}{' '}
      <RelativeDateDisplay value={sample.at}>
        <RelativeDateDisplay.Value value={sample.at} />
      </RelativeDateDisplay>
    </>
  ) : (
    t('test-sample-hint', 'No call received yet. Fill in what the other system will send.')
  );
};

const EventPicker = ({
  events,
  declared,
  value,
  onChange,
}: {
  events: TestEvent[];
  declared: readonly FieldInfo[];
  value: string;
  onChange: (next: string) => void;
}) => {
  const { t } = useTranslation('automations');
  const { relative } = useFormat();
  const { trigger } = useContext(BuilderContext);
  const labelOf = useDataLabel();
  const id = useId();

  const naming = { fallback: trigger?.label ?? t('trigger-kind', 'Trigger'), labelOf };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t('test-event', 'Try it with')}</Label>
      <Select value={value} onValueChange={(next) => next && onChange(next)}>
        <Select.Trigger id={id} className="w-full">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {events.map((event) => (
            <Select.Item key={event.id} value={event.id}>
              <span className="flex min-w-0 gap-2">
                <span className="truncate">{describeTestEvent(event, declared, naming)}</span>
                <span className="shrink-0 text-muted-foreground">{relative(event.occurredAt)}</span>
              </span>
            </Select.Item>
          ))}
          <Select.Item value="custom">{t('test-event-custom', 'My own example')}</Select.Item>
        </Select.Content>
      </Select>
    </div>
  );
};

const EventsError = ({ message, onRetry }: { message: string; onRetry: () => void }) => {
  const { t } = useTranslation('automations');

  return (
    <Alert variant="destructive">
      <IconAlertTriangle />
      <Alert.Title>{t('test-events-error', 'Could not load recent events')}</Alert.Title>
      <Alert.Description>
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-words">{message}</span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            {t('test-events-retry', 'Retry')}
          </Button>
        </div>
      </Alert.Description>
    </Alert>
  );
};

const JsonText = ({ state }: { state: TestPayloadState }) => {
  const { t } = useTranslation('automations');
  const error = state.parsed && !state.parsed.ok ? state.parsed.error : null;

  return (
    <div className="space-y-1.5">
      <Textarea
        aria-label={t('test-payload', 'Test data (JSON)')}
        text="code"
        rows={6}
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        value={state.text}
        onChange={(event) => state.editText(event.target.value)}
      />
      {error && (
        <p className="text-xs text-destructive-text">
          {t('test-payload-invalid', 'Invalid JSON object')}: {error}
        </p>
      )}
    </div>
  );
};

/** Where the form adds values: a webhook's body, or an event nobody declares; not a fixed shape. */
const openPath = (payload: TestPayload, webhook: boolean, declared: readonly FieldInfo[]) => {
  if (!webhook) return declared.length ? undefined : [];

  return isObject(payload.body) || !hasValue(payload.body) ? ['body'] : undefined;
};

/** The payload's values, split for the form, with where a payload nothing declares takes new ones. */
const testDataOf = (
  { parsed, selectedEvent, webhook }: TestPayloadState,
  declared: readonly FieldInfo[],
  used: readonly string[],
) => {
  if (!parsed?.ok) return null;

  const payload = parsed.value;

  const fields = webhook
    ? [...testFields(payload, [], ['body']), ...testFields(payload, [], ['query'])]
    : testFields(payload, declared);

  return {
    payload,
    ...splitFields(fields, { event: selectedEvent?.payload, used }),
    addAt: openPath(payload, webhook, declared),
  };
};

type TestData = NonNullable<ReturnType<typeof testDataOf>>;

const DataSource = ({ state }: { state: TestPayloadState }) => {
  const { t } = useTranslation('automations');

  if (state.webhook) return <SampleLine sample={state.sample} />;

  if (state.edited) return t('test-data-edited', 'Changed by you, for this test only.');

  return state.selectedEvent
    ? t('test-data-real', 'From the real event you picked.')
    : t('test-data-example', 'Example data. Change it to match your case.');
};

const ViewButtons = ({
  view,
  invalid,
  onView,
}: {
  view: View;
  invalid: boolean;
  onView: (view: View) => void;
}) => {
  const { t } = useTranslation('automations');
  const json = view === 'json';

  return (
    <div className="flex items-center justify-between gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        tone="muted"
        disabled={invalid}
        onClick={() => onView(json ? 'form' : 'json')}
      >
        {json ? <IconForms /> : <IconCode />}
        {json ? t('test-as-form', 'Back to the form') : t('test-as-json', 'Edit as JSON')}
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={invalid}
        onClick={() => onView('summary')}
      >
        {t('test-data-done', 'Done')}
      </Button>
    </div>
  );
};

/** What the test runs with: read it at a glance, edit it in a form, or as JSON for who wants it. */
const TestDataCard = ({
  state,
  data,
  view,
  onView,
}: {
  state: TestPayloadState;
  data: TestData | null;
  view: View;
  onView: (view: View) => void;
}) => {
  const { t } = useTranslation('automations');
  const id = useId();

  return (
    <section aria-labelledby={id} className="space-y-3 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={id} className="text-sm font-medium">
            {t('test-data', 'Test data')}
          </h3>
          <p className="text-xs text-muted-foreground">
            <DataSource state={state} />
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          {state.edited && (
            <Button type="button" variant="ghost" size="sm" onClick={state.resetText}>
              <IconRotate />
              {t('test-reset', 'Reset')}
            </Button>
          )}
          {view === 'summary' && (
            <Button type="button" variant="outline" size="sm" onClick={() => onView('form')}>
              <IconPencil />
              {t('test-data-edit', 'Edit')}
            </Button>
          )}
        </div>
      </div>
      {view === 'summary' && data && <TestDataSummary fields={data.main} payload={data.payload} />}
      {view === 'form' && data && <TestDataForm {...data} onChange={state.editPayload} />}
      {view === 'json' && <JsonText state={state} />}
      {view !== 'summary' && <ViewButtons view={view} invalid={!data} onView={onView} />}
    </section>
  );
};

export const TestPayloadFields = ({
  state,
  definition,
}: {
  state: TestPayloadState;
  definition: AutomationDefinition;
}) => {
  const { trigger } = useContext(BuilderContext);
  const [picked, setPicked] = useState<View | null>(null);

  const declared = state.webhook ? [] : eventDataFields(trigger);
  const data = testDataOf(state, declared, usedPaths(definition));
  const view = picked ?? (data?.addAt && !data.main.length ? 'form' : 'summary');

  return (
    <>
      {state.eventsError && <EventsError message={state.eventsError} onRetry={state.retryEvents} />}
      {state.pickerEvents.length > 0 && (
        <EventPicker
          events={state.pickerEvents}
          declared={declared}
          value={state.selectedEvent?.id ?? 'custom'}
          onChange={(source) => {
            state.selectSource(source);
            setPicked(source === 'custom' ? 'form' : 'summary');
          }}
        />
      )}
      {state.hasPayload && (
        <TestDataCard state={state} data={data} view={view} onView={setPicked} />
      )}
    </>
  );
};
