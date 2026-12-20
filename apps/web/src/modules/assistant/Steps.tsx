import { IconAlertTriangle, IconCompass } from '@tabler/icons-react';
import { Button, Collapsible, cn } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ActivityRow, intentsOf, searchLabel, stepLabel, stepNote } from './stepLabels';
import { SubagentLink } from './SubagentLink';
import { STATUS_TONE, ToolIcon, useConnectorIcon } from './toolMeta';
import type { Step } from './transcriptRows';
import { isWebStep, StepError, WebStepCard } from './WebStepCards';

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000));

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const Json = ({ label, value }: { label: string; value: unknown }) => (
  <div className="flex flex-col gap-1">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <pre className="max-h-48 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap">
      {JSON.stringify(value, null, 2)}
    </pre>
  </div>
);

export const LineTrigger = ({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) => (
  <Collapsible.Trigger
    render={
      <Button
        variant="ghost"
        size="sm"
        tone="muted"
        className={cn('group/line max-w-full justify-start', className)}
      />
    }
  >
    {children}
  </Collapsible.Trigger>
);

interface Timing {
  at: number | null;
  startedAt: number | null;
}

const Time = ({ at, startedAt }: Timing) => (
  <span className="ms-auto shrink-0 ps-2 font-mono text-muted-foreground tabular-nums">
    {at !== null && startedAt !== null && clock(at - startedAt)}
  </span>
);

const Caret = () => (
  <Collapsible.TriggerIcon className="size-2.5 shrink-0 opacity-0 group-hover/line:opacity-100 in-data-panel-open:opacity-100" />
);

const NODE_TONE = {
  running: 'border-primary/40 bg-background',
  done: 'bg-background',
  failed: 'border-destructive/30 bg-destructive/10',
} as const;

const Node = ({ status, children }: { status: Step['status']; children: ReactNode }) => (
  <span
    className={cn(
      'relative grid size-5 shrink-0 place-items-center rounded-full border',
      NODE_TONE[status],
      STATUS_TONE[status],
    )}
  >
    {status === 'running' && (
      <span
        aria-hidden
        className="absolute -inset-px animate-spin rounded-full border border-transparent border-t-primary"
      />
    )}
    <span key={status} className="icon-pop grid place-items-center">
      {children}
    </span>
  </span>
);

const Detail = ({ children }: { children: ReactNode }) => (
  <span className="max-w-32 shrink-0 truncate rounded-sm bg-muted px-1.5 text-xs text-muted-foreground">
    {children}
  </span>
);

const McpDetail = ({ slug }: { slug: string }) => {
  const { t } = useTranslation('assistant');
  const { connector, failed } = useConnectorIcon(slug);

  if (failed) {
    return (
      <Detail>
        <span className="text-destructive-text">
          {t('step.connectors-failed', 'Could not load connectors')}
        </span>
      </Detail>
    );
  }

  return <Detail>{connector?.name ?? slug}</Detail>;
};

const StepDetail = ({ step }: { step: Step }) => {
  if (step.mcp) return <McpDetail slug={step.mcp.slug} />;

  if (step.tool === 'webSearch' && step.status !== 'done' && step.query) {
    return <Detail>{step.query}</Detail>;
  }

  return null;
};

const StepNote = ({ step }: { step: Step }) => {
  const note = stepNote(step);

  return note ? <p className="text-xs break-words text-foreground">{note}</p> : null;
};

const RawDetails = ({ step }: { step: Step }) => {
  const { t } = useTranslation('assistant');

  return (
    <>
      <code className="font-mono text-xs text-muted-foreground">{step.name}</code>
      <Json label={t('step.input', 'Sent')} value={step.input} />
      {step.output !== null && <Json label={t('step.output', 'Returned')} value={step.output} />}
    </>
  );
};

const WebDetails = ({ step }: { step: Step }) => {
  const { t } = useTranslation('assistant');

  return (
    <>
      <WebStepCard step={step} />
      <Collapsible>
        <LineTrigger className="self-start">
          {t('step.raw', 'Raw details')}
          <Collapsible.TriggerIcon className="size-2.5 shrink-0" />
        </LineTrigger>
        <Collapsible.Panel>
          <div className="flex flex-col gap-2 pt-1">
            <RawDetails step={step} />
          </div>
        </Collapsible.Panel>
      </Collapsible>
    </>
  );
};

const StepRow = ({
  step,
  startedAt,
  index,
}: {
  step: Step;
  startedAt: number | null;
  index: number;
}) => {
  const { t } = useTranslation('assistant');
  const failed = step.status === 'failed';
  const web = isWebStep(step);
  const [wasWeb, setWasWeb] = useState(web);
  const [open, setOpen] = useState(web);

  if (web !== wasWeb) {
    setWasWeb(web);

    if (web) setOpen(true);
  }

  return (
    <li className="tl-rail step-reveal" style={{ '--step-index': String(index) }}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex items-center">
          <LineTrigger className="min-w-0 flex-1">
            <Node status={step.status}>
              {failed && !step.mcp ? (
                <IconAlertTriangle aria-hidden className="size-3" />
              ) : (
                <ToolIcon step={step} className="size-3" />
              )}
            </Node>
            <span className={cn('min-w-0 truncate', failed && 'text-destructive-text')}>
              {stepLabel(step, t)}
            </span>
            <StepDetail step={step} />
            <Caret />
            <Time at={step.status === 'running' ? null : step.at} startedAt={startedAt} />
          </LineTrigger>
          <SubagentLink conversationId={step.conversationId} />
        </div>
        <Collapsible.Panel>
          <div className="flex flex-col gap-2 pt-1 pb-2 pl-9">
            <StepError step={step} />
            <StepNote step={step} />
            {web ? <WebDetails step={step} /> : <RawDetails step={step} />}
          </div>
        </Collapsible.Panel>
      </Collapsible>
    </li>
  );
};

const groupStatus = (searches: Step[]): Step['status'] => {
  if (searches.some((step) => step.status === 'running')) return 'running';

  return searches.some((step) => step.status === 'failed') ? 'failed' : 'done';
};

const SearchesRow = ({
  searches,
  startedAt,
  index,
}: {
  searches: Step[];
  startedAt: number | null;
  index: number;
}) => {
  const { t } = useTranslation('assistant');
  const status = groupStatus(searches);
  const running = status === 'running';
  const failed = status === 'failed';

  return (
    <li className="tl-rail step-reveal" style={{ '--step-index': String(index) }}>
      <Collapsible>
        <LineTrigger className="w-full">
          <Node status={status}>
            <IconCompass aria-hidden className="size-3" />
          </Node>
          <span className={cn('min-w-0 truncate', failed && 'text-destructive-text')}>
            {searchLabel(running, t)}
          </span>
          {searches.length > 1 && <Detail>×{searches.length}</Detail>}
          <Caret />
          <Time at={running ? null : (searches.at(-1)?.at ?? null)} startedAt={startedAt} />
        </LineTrigger>
        <Collapsible.Panel>
          <ul className="flex flex-col gap-1 pb-2 pl-9 font-mono text-xs text-muted-foreground">
            {searches.map((step) => (
              <li key={step.key}>{step.query ?? t('step.search-any', 'What it can do')}</li>
            ))}
          </ul>
        </Collapsible.Panel>
      </Collapsible>
    </li>
  );
};

const IntentRow = ({ intent, index, ...timing }: Timing & { intent: string; index: number }) => (
  <li
    className="tl-rail step-reveal flex h-6 items-center gap-1 px-2 text-xs text-muted-foreground italic"
    style={{ '--step-index': String(index) }}
  >
    <span className="grid size-5 shrink-0 place-items-center">
      <span className="size-1.5 rounded-full bg-border" />
    </span>
    <span className="min-w-0 truncate">{intent}</span>
    <Time {...timing} />
  </li>
);

type TraceItem =
  | { key: string; step: Step }
  | { key: string; searches: Step[] }
  | { key: string; intent: string; at: number | null };

const traceOf = (rows: ActivityRow[]) => {
  const items: TraceItem[] = [];

  for (const row of rows) {
    if (row.kind === 'thinking') {
      intentsOf(row.text).forEach((intent, index) =>
        items.push({ key: `${row.key}-${index}`, intent, at: row.at }),
      );

      continue;
    }

    for (const step of row.steps) {
      const last = items.at(-1);

      if (step.tool !== 'searchApi') items.push({ key: step.key, step });
      else if (last && 'searches' in last) last.searches.push(step);
      else items.push({ key: step.key, searches: [step] });
    }
  }

  return items;
};

export const TraceList = ({
  rows,
  startedAt,
}: {
  rows: ActivityRow[];
  startedAt: number | null;
}) => (
  <ol className="flex flex-col py-1">
    {traceOf(rows).map((item, index) => {
      if ('intent' in item) {
        return (
          <IntentRow
            key={item.key}
            intent={item.intent}
            at={item.at}
            startedAt={startedAt}
            index={index}
          />
        );
      }

      if ('searches' in item) {
        return (
          <SearchesRow
            key={item.key}
            searches={item.searches}
            startedAt={startedAt}
            index={index}
          />
        );
      }

      return <StepRow key={item.key} step={item.step} startedAt={startedAt} index={index} />;
    })}
  </ol>
);
