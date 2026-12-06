import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { type UseQueryResult, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '@erxes/core-contract/client';
import { ONBOARDING_NS } from '../i18n';
import type { Channel, SetupAnswers } from './answers';

const LIVE_POLL_MS = 4000;

const TAGS_INPUT = { type: 'customer' } as const;

const NEWEST_CUSTOMERS = { limit: 100 } as const;

const BUSINESS_PROFILE = 'business_profile';

const CHANNEL_APPS: Record<Channel, readonly string[]> = {
  messenger: ['facebook'],
  email: ['smtp', 'amazon-ses', 'sendgrid'],
  telegram: ['telegram'],
  phone: ['callpro', 'twilio'],
  website: [],
};

type Count = number | 'failed';

type Row = { key: string; count: Count; shown: boolean; capped?: boolean };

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

const madeSince = (since: string | null) => {
  const start = since === null ? null : Date.parse(since);

  return (row: { createdAt: string; updatedAt?: string }) =>
    start !== null && Date.parse(row.updatedAt ?? row.createdAt) >= start;
};

type Connection = { key: string; status: string; createdAt: string };

const connectedSince = (
  rows: readonly Connection[],
  apps: readonly string[],
  fresh: ReturnType<typeof madeSince>,
) =>
  rows.filter(
    (row) =>
      row.status === 'active' && apps.includes(row.key) && fresh({ createdAt: row.createdAt }),
  ).length;

export const useReadiness = (live: boolean, answers: SetupAnswers, since: string | null) => {
  const refetchInterval = live ? LIVE_POLL_MS : false;
  const importing = answers.source === 'tool' || answers.source === 'files';
  const apps = answers.channels.flatMap((channel) => CHANNEL_APPS[channel]);
  const fresh = madeSince(since);
  const memories = useQuery(orpc.assistant.memories.queryOptions({ refetchInterval }));
  const skills = useQuery(orpc.assistant.skills.queryOptions({ refetchInterval }));
  const tags = useQuery(orpc.tags.list.queryOptions({ input: TAGS_INPUT, refetchInterval }));

  const customers = useQuery(
    orpc.customers.list.queryOptions({
      input: NEWEST_CUSTOMERS,
      refetchInterval,
      enabled: importing,
    }),
  );

  const connections = useQuery(
    orpc.integrations.connections.queryOptions({
      input: {},
      refetchInterval,
      enabled: apps.length > 0,
    }),
  );

  const imported = countOf(
    customers,
    (data) => data.data.filter(({ createdAt }) => fresh({ createdAt })).length,
  );

  const rows: Row[] = [
    {
      key: 'memory',
      shown: false,
      count: countOf(
        memories,
        (data) => data.data.filter((row) => row.key === BUSINESS_PROFILE && fresh(row)).length,
      ),
    },
    { key: 'skill', shown: false, count: countOf(skills, (data) => data.org.filter(fresh).length) },
    {
      key: 'tags',
      shown: true,
      count: countOf(
        tags,
        (data) => data.data.filter(({ createdAt }) => fresh({ createdAt })).length,
      ),
    },
    ...(importing
      ? [
          {
            key: 'customers',
            shown: true,
            count: imported,
            capped: imported === NEWEST_CUSTOMERS.limit,
          },
        ]
      : []),
    ...(apps.length > 0
      ? [
          {
            key: 'channels',
            shown: true,
            count: countOf(connections, (data) => connectedSince(data.data, apps, fresh)),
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

const stateKey = (failed: boolean, done: boolean) => {
  if (failed) return 'state-failed';

  return done ? 'state-done' : 'state-pending';
};

const ReadinessRow = ({ label, row }: { label: string; row: Row | null }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const format = useFormat();
  const count = row?.count ?? null;
  const done = count === null || (count !== 'failed' && count > 0);
  const failed = count === 'failed';

  return (
    <li
      data-done={done || undefined}
      data-failed={failed || undefined}
      className="group flex items-center gap-2.5 text-sm"
    >
      <span className="sr-only">{t(stateKey(failed, done))}</span>
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-full border text-transparent transition-colors group-data-done:border-success group-data-done:bg-success group-data-done:text-white group-data-failed:border-destructive group-data-failed:text-destructive-text"
      >
        {failed ? (
          <IconAlertTriangle className="size-3" stroke={3} />
        ) : (
          <IconCheck className="size-3" stroke={3} />
        )}
      </span>
      <span className="flex-1 text-muted-foreground group-data-done:text-foreground">{label}</span>
      {row?.shown && typeof count === 'number' && count > 0 && (
        <span className="text-xs tabular-nums text-muted-foreground">
          {format.count(count, row.capped)}
        </span>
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
        <ReadinessRow label={t('ready-profile')} row={null} />
        {readiness.rows.map((row) => (
          <ReadinessRow key={row.key} label={t(`ready-${row.key}`)} row={row} />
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
