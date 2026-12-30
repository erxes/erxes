import type {
  Automation,
  AutomationDefinition,
  AutomationStep,
  DataField,
} from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconFlask } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Label, Spinner, Switch } from 'erxes-ui';
import { useContext, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { ContactSelect } from '~/modules/contacts/components/ContactPicker';
import { BuilderContext } from './builder/BuilderContext';
import { armsOf } from './builder/flowModel';
import { TestPayloadFields } from './TestPayloadFields';
import { useTestPayload } from './useTestPayload';
import { TestTrace } from './TestTrace';

const EMPTY_FIELDS: DataField[] = [];

const waitsForEvents = (steps: AutomationStep[]): boolean =>
  steps.some(
    (step) => step.type === 'wait_for' || armsOf(step).some((arm) => waitsForEvents(arm.steps)),
  );

const RecordPick = ({
  subject,
  value,
  onChange,
}: {
  subject: 'customer' | 'company';
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}) => {
  const { t } = useTranslation('automations');
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {subject === 'customer' ? t('test-customer', 'Customer') : t('test-company', 'Company')}
      </Label>
      <ContactSelect
        kind={subject}
        id={id}
        value={value}
        onValueChange={onChange}
        noneLabel={t('pick-record', 'Pick one')}
      />
    </div>
  );
};

export const TestPanel = ({
  automation,
  definition,
  subject,
  dirty,
}: {
  automation: Automation;
  definition: AutomationDefinition;
  subject: 'customer' | 'company' | null;
  dirty: boolean;
}) => {
  const { t } = useTranslation('automations');
  const id = useId();
  const { trigger: triggerInfo } = useContext(BuilderContext);
  const [recordId, setRecordId] = useState<string>();
  const [assume, setAssume] = useState(false);

  const canManage = useCan()('automations.manage');
  const sendDraft = dirty && canManage;
  const activeDefinition = sendDraft ? definition : automation.definition;
  const run = useMutation(orpc.automations.test.mutationOptions());

  const state = useTestPayload({
    automation,
    trigger: activeDefinition.trigger,
    sendDraft,
    triggerFields: triggerInfo?.fields ?? EMPTY_FIELDS,
  });

  const eventHasSubject = Boolean(
    state.selectedEvent?.subjectType && state.selectedEvent.subjectId,
  );

  // A real event brings its own person or company, unless that record is gone.
  const picksRecord = !state.webhook && subject !== null && !state.selectedEvent?.subjectName;

  const blocked =
    (state.parsed !== null && !state.parsed.ok) || (picksRecord && !recordId && !eventHasSubject);

  const test = () => {
    if (state.parsed && !state.parsed.ok) return;

    run.mutate({
      id: automation.id,
      ...(sendDraft ? { definition } : {}),
      ...(state.selectedEvent ? { eventId: state.selectedEvent.id } : {}),
      ...(state.parsed?.ok && (!state.selectedEvent || state.edited)
        ? { payload: state.parsed.value }
        : {}),
      ...(picksRecord && recordId ? { subjectType: subject, subjectId: recordId } : {}),
      assumeEventHappens: assume,
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t(
          'test-description',
          'Shows what each step would do, unsaved changes included. Nothing is sent or changed.',
        )}
      </p>
      {picksRecord && <RecordPick subject={subject} value={recordId} onChange={setRecordId} />}
      <TestPayloadFields state={state} definition={activeDefinition} />
      {waitsForEvents(activeDefinition.steps) && (
        <div className="flex items-center gap-2 text-sm">
          <Switch id={`${id}-assume`} checked={assume} onCheckedChange={setAssume} />
          <Label htmlFor={`${id}-assume`} variant="option">
            {t('assume-event', 'Waits for events: assume the event happens')}
          </Label>
        </div>
      )}
      <Button className="w-full" disabled={run.isPending || blocked} onClick={test}>
        {run.isPending ? <Spinner size="sm" /> : <IconFlask />}
        {t('run-test', 'Run the test')}
      </Button>
      {run.isError && <p className="text-sm text-destructive-text">{messageOf(run.error)}</p>}
      {run.data && <TestTrace result={run.data} steps={activeDefinition.steps} />}
    </div>
  );
};
