import { IconAlertTriangle, IconArrowRight, IconCheck } from '@tabler/icons-react';
import { type UseQueryResult, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { orpc } from '@erxes/core-contract/client';
import { useConversation, useRunEnded } from '~/modules/assistant/useConversation';
import { ONBOARDING_NS } from '../i18n';
import { onboardingThreadState, useOnboardingScope } from '../state/onboardingState';
import type { useFinishOnboarding } from '../useFinishOnboarding';
import { ExampleDataSwitch } from './ExampleDataSwitch';
import { InviteCard } from './InviteCard';
import { SetupChat } from './SetupChat';

const LIVE_POLL_MS = 4000;

const TAGS_INPUT = { type: 'customer' } as const;

type Count = number | 'failed';

const countOf = <T,>(query: UseQueryResult<T>, count: (data: T) => number): Count => {
  if (query.data !== undefined) return count(query.data);

  return query.isError ? 'failed' : 0;
};

const useReadiness = (live: boolean) => {
  const refetchInterval = live ? LIVE_POLL_MS : false;
  const memories = useQuery(orpc.assistant.memories.queryOptions({ refetchInterval }));
  const skills = useQuery(orpc.assistant.skills.queryOptions({ refetchInterval }));
  const tags = useQuery(orpc.tags.list.queryOptions({ input: TAGS_INPUT, refetchInterval }));

  const counts = {
    memories: countOf(memories, (data) => data.data.length),
    skills: countOf(skills, (data) => data.personal.length + data.org.length),
    tags: countOf(tags, (data) => data.data.length),
  };

  const failed = [memories, skills, tags].filter((query) => query.isError);

  return {
    counts,
    failed: failed.length > 0,
    retry: () => Promise.all(failed.map((query) => query.refetch())),
  };
};

const useRefreshReadiness = () => {
  const client = useQueryClient();

  return () =>
    Promise.all(
      [orpc.assistant.memories.key(), orpc.assistant.skills.key(), orpc.tags.list.key()].map(
        (queryKey) => client.invalidateQueries({ queryKey }),
      ),
    );
};

const ReadinessRow = ({ label, count }: { label: string; count: Count | null }) => {
  const done = count === null || (count !== 'failed' && count > 0);
  const failed = count === 'failed';

  return (
    <li
      data-done={done || undefined}
      data-failed={failed || undefined}
      className="group flex items-center gap-2.5 text-sm"
    >
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full border text-transparent transition-colors group-data-done:border-success group-data-done:bg-success group-data-done:text-white group-data-failed:border-destructive group-data-failed:text-destructive-text">
        {failed ? (
          <IconAlertTriangle className="size-3" stroke={3} />
        ) : (
          <IconCheck className="size-3" stroke={3} />
        )}
      </span>
      <span className="flex-1 text-muted-foreground group-data-done:text-foreground">{label}</span>
      {typeof count === 'number' && count > 0 && (
        <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
      )}
    </li>
  );
};

const Readiness = ({ readiness }: { readiness: ReturnType<typeof useReadiness> }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { t: tCommon } = useTranslation('common', { keyPrefix: 'query-state' });
  const { counts } = readiness;

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-background p-4">
      <h2 className="text-sm font-semibold">{t('ready-title')}</h2>
      <ul className="flex flex-col gap-2.5" aria-label={t('ready-title')}>
        <ReadinessRow label={t('ready-profile')} count={null} />
        <ReadinessRow label={t('ready-memory')} count={counts.memories} />
        <ReadinessRow label={t('ready-skill')} count={counts.skills} />
        <ReadinessRow label={t('ready-tags')} count={counts.tags} />
      </ul>
      {readiness.failed && (
        <div role="alert" className="flex items-center gap-2 text-xs">
          <span className="flex-1 text-destructive-text">{t('ready-failed')}</span>
          <Button variant="outline" size="sm" onClick={() => void readiness.retry()}>
            {tCommon('retry')}
          </Button>
        </div>
      )}
    </section>
  );
};

type Finish = ReturnType<typeof useFinishOnboarding>;

export const StudioStep = ({ finish }: { finish: Finish }) => {
  const setThreadId = useSetAtom(onboardingThreadState(useOnboardingScope()));
  const [chat, setChat] = useState(0);

  return (
    <Studio
      key={chat}
      finish={finish}
      onReset={() => {
        setThreadId(null);
        setChat((current) => current + 1);
      }}
    />
  );
};

const Studio = ({ finish, onReset }: { finish: Finish; onReset: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const [threadId, setThreadId] = useAtom(onboardingThreadState(useOnboardingScope()));
  const view = useConversation({ key: 'onboarding', threadId }, setThreadId, true, null);
  const running = view.busy || (threadId !== null && view.watch.isPending);
  const readiness = useReadiness(running);
  const refresh = useRefreshReadiness();
  const [exampleData, setExampleData] = useState(false);
  const ready = Object.values(readiness.counts).every((count) => count !== 'failed' && count > 0);
  const entering = finish.isPending && finish.variables.via === 'enter';

  useRunEnded(running, () => void refresh());

  return (
    <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
      <section className="flex min-h-128 flex-col overflow-hidden rounded-2xl border bg-background shadow-sm lg:col-span-2 lg:h-160">
        <SetupChat view={view} threadId={threadId} onReset={onReset} />
      </section>
      <aside className="flex flex-col gap-3">
        <Readiness readiness={readiness} />
        <InviteCard />
        <ExampleDataSwitch
          label={t('example-data-ai')}
          checked={exampleData}
          onChange={setExampleData}
        />
        <Button
          size="lg"
          variant={ready ? 'default' : 'outline'}
          disabled={finish.isPending}
          onClick={() => finish.mutate({ exampleData, via: 'enter' })}
        >
          {entering ? <Spinner size="sm" /> : <IconArrowRight />}
          {t('enter-workspace')}
        </Button>
      </aside>
    </div>
  );
};
