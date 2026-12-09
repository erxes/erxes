import { IconAlertTriangle } from '@tabler/icons-react';
import { Collapsible } from 'erxes-ui';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { LineTrigger, TraceList } from './Steps';
import { type ActivityRow, intentsOf, liveLabel } from './stepLabels';
import { ThinkingLine } from './ThinkingLine';
import { ToolIcon, toolKey } from './toolMeta';
import type { Step } from './transcriptRows';

const STACKED = 4;

const spoken = (ms: number, t: TFunction<'assistant'>) => {
  const seconds = Math.max(1, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);

  if (!minutes) return t('duration.seconds', '{{seconds}}s', { seconds });

  return seconds % 60
    ? t('duration.minutes', '{{minutes}}m {{seconds}}s', { minutes, seconds: seconds % 60 })
    : t('duration.whole-minutes', '{{minutes}}m', { minutes });
};

const stoppedUnlessLive = (steps: Step[], live: boolean, stopped: string) =>
  live
    ? steps
    : steps.map((step) =>
        step.status === 'running' ? { ...step, status: 'failed' as const, error: stopped } : step,
      );

const usedTools = (steps: Step[]) => {
  const seen = new Map<string, Step>();

  steps.forEach((step) => {
    if (!seen.has(toolKey(step))) seen.set(toolKey(step), step);
  });

  return [...seen.values()].slice(0, STACKED);
};

const Live = ({ rows }: { rows: ActivityRow[] }) => {
  const { t } = useTranslation('assistant');

  return (
    <Collapsible.Trigger className="group/line flex max-w-full cursor-pointer self-start">
      <span className="flex min-w-0 items-center gap-1 py-1 text-muted-foreground">
        <ThinkingLine label={liveLabel(rows, t)} />
        <Collapsible.TriggerIcon className="size-2.5 shrink-0 opacity-0 group-hover/line:opacity-100 in-data-panel-open:opacity-100" />
      </span>
    </Collapsible.Trigger>
  );
};

const Summary = ({
  steps,
  elapsed,
  failed,
}: {
  steps: Step[];
  elapsed: number | null;
  failed: number;
}) => {
  const { t } = useTranslation('assistant');
  const used = usedTools(steps);

  return (
    <LineTrigger className="w-auto self-start">
      {used.length > 0 && (
        <span aria-hidden className="flex shrink-0 -space-x-1.5">
          {used.map((step) => (
            <span
              key={toolKey(step)}
              className="grid size-5 place-items-center rounded-full border bg-background text-muted-foreground ring-2 ring-background"
            >
              <ToolIcon step={step} className="size-3" />
            </span>
          ))}
        </span>
      )}
      <span className="shrink-0">
        {elapsed !== null
          ? t('worked', 'Worked for {{duration}}', { duration: spoken(elapsed, t) })
          : t('steps', {
              count: steps.length,
              defaultValue_one: '{{count}} step',
              defaultValue_other: '{{count}} steps',
            })}
      </span>
      {elapsed !== null && steps.length > 0 && (
        <span aria-hidden className="shrink-0 text-muted-foreground tabular-nums">
          · {steps.length}
        </span>
      )}
      {failed > 0 && (
        <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-destructive/10 px-1.5 text-destructive-text">
          <IconAlertTriangle aria-hidden className="size-3" />
          {failed}
        </span>
      )}
      <Collapsible.TriggerIcon className="size-2.5 shrink-0" />
    </LineTrigger>
  );
};

export const RunTrace = ({
  rows,
  live,
  startedAt,
  endedAt,
}: {
  rows: ActivityRow[];
  live: boolean;
  startedAt: number | null;
  endedAt: number | null;
}) => {
  const { t } = useTranslation('assistant');
  const stopped = t('step.stopped', 'Stopped');

  const shown = rows.map((row) =>
    row.kind === 'steps' ? { ...row, steps: stoppedUnlessLive(row.steps, live, stopped) } : row,
  );

  const steps = shown.flatMap((row) => (row.kind === 'steps' ? row.steps : []));
  const failed = steps.filter((step) => step.status === 'failed').length;

  const listed =
    steps.length > 0 ||
    shown.some((row) => row.kind === 'thinking' && intentsOf(row.text).length > 0);

  if (live ? !rows.length : !listed) return null;

  const elapsed = startedAt !== null && endedAt !== null ? endedAt - startedAt : null;

  return (
    <Collapsible className="flex flex-col">
      {live ? <Live rows={shown} /> : <Summary steps={steps} elapsed={elapsed} failed={failed} />}
      <Collapsible.Panel>
        <TraceList rows={shown} startedAt={startedAt} />
      </Collapsible.Panel>
    </Collapsible>
  );
};
