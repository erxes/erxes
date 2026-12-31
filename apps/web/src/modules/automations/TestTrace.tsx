import type { AutomationStep, coreContract, DryRunStep } from '@erxes/core-contract';
import type { InferContractRouterOutputs } from '@orpc/contract';
import { IconAlertTriangle, IconCode, IconMail } from '@tabler/icons-react';
import { Alert, Badge, Button } from 'erxes-ui';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { EmailHtml } from '~/modules/email/EmailHtml';
import { BuilderContext } from './builder/BuilderContext';
import { findStep } from './builder/flowModel';
import { JsonView } from './builder/JsonView';
import { useStepText } from './builder/useStepText';
import { useDataLabel } from './useDataLabel';

export type TestResult = InferContractRouterOutputs<typeof coreContract>['automations']['test'];

const EmailHeaders = z.object({
  to: z
    .union([z.string(), z.array(z.string())])
    .nullable()
    .optional(),
  cc: z
    .union([z.string(), z.array(z.string())])
    .nullable()
    .optional(),
  subject: z.string().nullable().optional(),
});

const formatRecipient = (value: string | string[] | null | undefined) =>
  Array.isArray(value) ? value.join(', ') : (value ?? undefined);

/** What a step gets, each input under the label its form shows. */
const StepInput = ({ item }: { item: DryRunStep }) => {
  const { knownActions } = useContext(BuilderContext);
  const labelOf = useDataLabel();
  const fields = knownActions.find((action) => action.type === item.type)?.fields ?? [];

  return (
    <JsonView
      value={item.input}
      labels={new Map(fields.map((field) => [field.key, labelOf(field.label)]))}
    />
  );
};

const EmailPreview = ({ html, item }: { html: string; item: DryRunStep }) => {
  const { t } = useTranslation('automations');
  const [showRaw, setShowRaw] = useState(false);
  const parsed = EmailHeaders.safeParse(item.input);
  const headers = parsed.success ? parsed.data : null;
  const to = formatRecipient(headers?.to);
  const cc = formatRecipient(headers?.cc);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowRaw((current) => !current)}
        >
          {showRaw ? <IconMail className="size-3.5" /> : <IconCode className="size-3.5" />}
          {showRaw ? t('test-email-preview', 'Email preview') : t('test-raw-input', 'All values')}
        </Button>
      </div>
      {showRaw ? (
        <StepInput item={item} />
      ) : (
        <div className="overflow-hidden rounded-md border bg-background">
          {(to || cc || headers?.subject) && (
            <dl className="space-y-0.5 border-b bg-muted/40 px-3 py-2 text-xs">
              {to && (
                <div className="flex gap-2">
                  <dt className="shrink-0 text-muted-foreground">{t('test-to', 'To')}</dt>
                  <dd className="min-w-0 break-words">{to}</dd>
                </div>
              )}
              {cc && (
                <div className="flex gap-2">
                  <dt className="shrink-0 text-muted-foreground">{t('test-cc', 'Cc')}</dt>
                  <dd className="min-w-0 break-words">{cc}</dd>
                </div>
              )}
              {headers?.subject && (
                <div className="flex gap-2">
                  <dt className="shrink-0 text-muted-foreground">{t('test-subject', 'Subject')}</dt>
                  <dd className="min-w-0 font-medium break-words">{headers.subject}</dd>
                </div>
              )}
            </dl>
          )}
          <EmailHtml
            html={html}
            label={t('test-email-preview', 'Email preview')}
            className="h-auto max-h-96 p-4"
          />
        </div>
      )}
    </div>
  );
};

const TraceStep = ({ item, steps }: { item: DryRunStep; steps: AutomationStep[] }) => {
  const { t } = useTranslation('automations');
  const step = findStep(steps, item.stepId);
  const title = useStepText(step)?.title ?? t(`step-type.${item.type}`, item.type);
  const hasHtml = typeof item.html === 'string' && item.html.trim().length > 0;

  return (
    <li className="space-y-1.5 rounded-md border p-2.5 text-sm">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
        <Badge variant={item.problem ? 'destructive' : 'secondary'}>{item.outcome}</Badge>
      </div>
      {item.problem && <p className="text-xs text-destructive-text">{item.problem}</p>}
      {hasHtml && item.html ? (
        <EmailPreview html={item.html} item={item} />
      ) : (
        item.input !== null && item.input !== undefined && <StepInput item={item} />
      )}
    </li>
  );
};

export const TestTrace = ({ result, steps }: { result: TestResult; steps: AutomationStep[] }) => {
  const { t } = useTranslation('automations');

  return (
    <div className="space-y-2">
      {result.problems.length > 0 && (
        <Alert variant="destructive">
          <IconAlertTriangle />
          <Alert.Title>{t('test-problems', 'Fix before saving or turning on')}</Alert.Title>
          <Alert.Description>
            <ul className="space-y-1 text-destructive-text">
              {result.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Alert.Description>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Badge variant={result.triggerMatches ? 'success' : 'warning'}>
          {result.triggerMatches
            ? t('trigger-matches', 'The trigger’s conditions hold')
            : t('trigger-not', 'The trigger’s conditions don’t hold')}
        </Badge>
        {result.goalMetAtStart && (
          <Badge variant="info">{t('goal-already', 'Goal already met')}</Badge>
        )}
      </div>
      <ol className="space-y-2">
        {result.trace.map((item) => (
          <TraceStep key={item.stepId} item={item} steps={steps} />
        ))}
      </ol>
    </div>
  );
};
