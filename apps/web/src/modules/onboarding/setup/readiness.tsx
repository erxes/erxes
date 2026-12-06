import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { type UseQueryResult, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '@erxes/core-contract/client';
import { ONBOARDING_NS } from '../i18n';
import type { Channel, SetupAnswers } from './answers';

const LIVE_POLL_MS = 4000;

const TAGS_INPUT = { type: 'customer' } as const;

const CHANNEL_APPS: Record<Channel, readonly string[]> = {
  messenger: ['facebook'],
  email: ['smtp', 'amazon-ses', 'sendgrid'],
  telegram: ['telegram'],
  phone: ['callpro', 'twilio'],
  website: [],
};

type Count = number | 'failed';

const countOf = <T,>(query: UseQueryResult<T>, count: (data: T) => number): Count => {
  if (query.data !== undefined) return count(query.data);

  return query.isError ? 'failed' : 0;
};

const READINESS_KEYS = [
  orpc.assistant.memories.key(),
  orpc.assistant.skills.key(),
  orpc.tags.list.key(),
  orpc.customers.list.key(),
  orpc.integrations.connections.key(),
];

export const useReadiness = (live: boolean, answers: SetupAnswers) => {
  const refetchInterval = live ? LIVE_POLL_MS : false;
  const importing = answers.source === 'tool' || answers.source === 'files';
  const apps = answers.channels.flatMap((channel) => CHANNEL_APPS[channel]);
  const memories = useQuery(orpc.assistant.memories.queryOptions({ refetchInterval }));
  const skills = useQuery(orpc.assistant.skills.queryOptions({ refetchInterval }));
  const tags = useQuery(orpc.tags.list.queryOptions({ input: TAGS_INPUT, refetchInterval }));

  const customers = useQuery(
    orpc.customers.list.queryOptions({ input: { limit: 1 }, refetchInterval, enabled: importing }),
  );

  const connections = useQuery(
    orpc.integrations.connections.queryOptions({
      input: {},
      refetchInterval,
      enabled: apps.length > 0,
    }),
  );

  const rows = [
    { key: 'memory', count: countOf(memories, (data) => data.data.length) },
    { key: 'skill', count: countOf(skills, (data) => data.personal.length + data.org.length) },
    { key: 'tags', count: countOf(tags, (data) => data.data.length) },
    ...(importing
      ? [{ key: 'customers', count: countOf(customers, (data) => data.totalCount ?? 0) }]
      : []),
    ...(apps.length > 0
      ? [
          {
            key: 'channels',
            count: countOf(
              connections,
              (data) =>
                data.data.filter((row) => row.status === 'active' && apps.includes(row.key)).length,
            ),
          },
        ]
      : []),
  ];

  const failed = [memories, skills, tags, customers, connections].filter((query) => query.isError);

  return {
    rows,
    ready: rows.every(({ count }) => count !== 'failed' && count > 0),
    failed: failed.length > 0,
    retry: () => Promise.all(failed.map((query) => query.refetch())),
  };
};

export const useRefreshReadiness = () => {
  const client = useQueryClient();

  return () =>
    Promise.all(READINESS_KEYS.map((queryKey) => client.invalidateQueries({ queryKey })));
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

export const Readiness = ({ readiness }: { readiness: ReturnType<typeof useReadiness> }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { t: tCommon } = useTranslation('common', { keyPrefix: 'query-state' });

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-background p-4">
      <h2 className="text-sm font-semibold">{t('ready-title')}</h2>
      <ul className="flex flex-col gap-2.5" aria-label={t('ready-title')}>
        <ReadinessRow label={t('ready-profile')} count={null} />
        {readiness.rows.map(({ key, count }) => (
          <ReadinessRow key={key} label={t(`ready-${key}`)} count={count} />
        ))}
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
