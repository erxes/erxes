import { IconAlertTriangle } from '@tabler/icons-react';
import { Collapsible } from 'erxes-ui';
import type { TFunction } from 'i18next';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { clock, LineTrigger, TraceList } from './Steps';
import { type ActivityRow, domainOf, intentsOf, liveLabel, liveStep } from './stepLabels';
import { ThinkingLine } from './ThinkingLine';
import { ToolIcon, toolKey } from './toolMeta';
import type { Step } from './transcriptRows';

const STACKED = 4;

const DOMAINS = 5;

const SearchUrls = z.object({ results: z.array(z.object({ url: z.string() })) });

const useNow = (ticking: boolean) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!ticking) return undefined;

    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [ticking]);

  return now;
};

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

const domainsOf = (steps: Step[]) => {
  const urls = steps.flatMap((step) => {
    if (step.tool === 'readWebPage') return [step.url];

    if (step.tool !== 'webSearch') return [];

    return (SearchUrls.safeParse(step.output).data?.results ?? []).map((result) => result.url);
  });

  return [...new Set(urls.map(domainOf).filter((domain) => domain !== null))].slice(-DOMAINS);
};

const usedTools = (steps: Step[]) => {
  const seen = new Map<string, Step>();

  steps.forEach((step) => {
    if (!seen.has(toolKey(step))) seen.set(toolKey(step), step);
  });

  return [...seen.values()].slice(0, STACKED);
};

const Live = ({
  rows,
  steps,
  elapsed,
}: {
  rows: ActivityRow[];
  steps: Step[];
  elapsed: number | null;
}) => {
  const { t } = useTranslation('assistant');
  const domains = domainsOf(steps);

  return (
    <div className="relative flex flex-col gap-1 self-start overflow-hidden rounded-lg border bg-background/80 py-1 pr-2 pl-1 shadow-xs">
      <LineTrigger className="w-auto">
        <ThinkingLine label={liveLabel(rows, t)} step={liveStep(rows)} />
        {elapsed !== null && (
          <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
            {clock(elapsed)}
          </span>
        )}
        <Collapsible.TriggerIcon className="size-2.5 shrink-0" />
      </LineTrigger>
      {domains.length > 0 && (
        <ul className="flex flex-wrap gap-1 px-2 pb-1">
          {domains.map((domain) => (
            <li
              key={domain}
              className="step-reveal max-w-40 truncate rounded-full border bg-muted px-2 text-xs text-muted-foreground"
            >
              {domain}
            </li>
          ))}
        </ul>
      )}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 progress-sheen" />
    </div>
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
  const now = useNow(live);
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

  const end = live ? now : endedAt;
  const elapsed = startedAt !== null && end !== null ? end - startedAt : null;

  return (
    <Collapsible className="flex flex-col">
      {live ? (
        <Live rows={shown} steps={steps} elapsed={elapsed} />
      ) : (
        <Summary steps={steps} elapsed={elapsed} failed={failed} />
      )}
      <Collapsible.Panel>
        <TraceList rows={shown} startedAt={startedAt} />
      </Collapsible.Panel>
    </Collapsible>
  );
};
