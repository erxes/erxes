import type { EbarimtPurchaseLink, EbarimtSettings } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  DatePicker,
  Input,
  Select,
  Spinner,
  toIsoDay,
  useFormat,
  useToast,
} from 'erxes-ui';
import { useDeferredValue, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';
import { useCan } from '~/modules/auth/session';
import { PurchaseLinkSection } from './EbarimtPurchaseLink';
import { NoPurchases, PurchaseRows } from './EbarimtPurchaseRows';

interface DayRange {
  from: string;
  to: string;
}

/** The month so far: from its first day to today. */
const thisMonth = (): DayRange => {
  const today = new Date();

  return {
    from: toIsoDay(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toIsoDay(today),
  };
};

/** How the last fetch went: still asking, what it read, or why it stopped. */
const FetchState = ({ link }: { link: EbarimtPurchaseLink }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const fmt = useFormat();

  if (!link.fetchStatus || !link.fetchFrom || !link.fetchTo) return null;

  const days = `${fmt.date(link.fetchFrom)} – ${fmt.date(link.fetchTo)}`;

  if (link.fetchStatus === 'running') {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner size="sm" />
        {t('running', 'Fetching {{days}}: {{count}} bills so far', {
          days,
          count: link.fetchCount,
        })}
      </p>
    );
  }

  return link.fetchStatus === 'failed' ? (
    <p className="text-sm text-destructive-text">
      {t('failed', 'Fetching {{days}} stopped: {{error}}', { days, error: link.fetchError ?? '' })}
    </p>
  ) : (
    <p className="text-sm text-muted-foreground">
      {t('done', 'Fetched {{count}} bills for {{days}}, {{when}}', {
        count: link.fetchCount,
        days,
        when: link.fetchedAt ? fmt.dateTime(link.fetchedAt) : '',
      })}
    </p>
  );
};

/** The days to fetch and list, and the button that asks eBarimt for them. */
const FetchBar = ({
  ebarimtId,
  link,
  range,
  onRange,
}: {
  ebarimtId: string;
  link: EbarimtPurchaseLink | null;
  range: DayRange;
  onRange: (range: DayRange) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const { toast } = useToast();
  const client = useQueryClient();
  const running = link?.fetchStatus === 'running';

  const fetch = useMutation(
    orpc.ebarimt.fetchPurchases.mutationOptions({
      onSuccess: (next) =>
        client.setQueryData(orpc.ebarimt.purchaseLink.queryKey({ input: { ebarimtId } }), next),
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('fetch-failed', 'Could not fetch'),
          description: messageOf(error),
        }),
    }),
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-96 max-w-full">
        <DatePicker
          mode="range"
          value={range}
          placeholder={t('days', 'Days')}
          onChange={(picked) => {
            if (picked && !(picked instanceof Date) && !Array.isArray(picked) && picked.from) {
              const from = toIsoDay(picked.from);

              onRange({ from, to: picked.to ? toIsoDay(picked.to) : from });
            }
          }}
        />
      </div>
      {link && (
        <Button
          disabled={running || fetch.isPending}
          onClick={() => fetch.mutate({ ebarimtId, ...range })}
        >
          {fetch.isPending ? <Spinner size="sm" /> : t('fetch', 'Fetch from eBarimt')}
        </Button>
      )}
    </div>
  );
};

/** The fetched purchases for the days, found by bill, seller number or name; live while a fetch runs. */
const PurchaseList = ({
  ebarimtId,
  range,
  link,
}: {
  ebarimtId: string;
  range: DayRange;
  link: EbarimtPurchaseLink | null;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });
  const [typed, setTyped] = useState('');
  const search = useDeferredValue(typed.trim());
  const client = useQueryClient();
  const running = link?.fetchStatus === 'running';

  const purchases = useInfiniteQuery({
    ...orpc.ebarimt.purchases.infiniteOptions({
      input: (page) => ({ ...page, ebarimtId, ...range, ...(search && { search }) }),
      ...forwardPaging(50),
    }),
    refetchInterval: running ? 5000 : false,
  });

  // A fetch that just ended may have saved its last month after the list last looked.
  const fetchedAt = link?.fetchedAt;

  useEffect(() => {
    if (fetchedAt) void client.invalidateQueries({ queryKey: orpc.ebarimt.purchases.key() });
  }, [client, fetchedAt]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder={t('search', 'Bill, seller number or name')}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        {purchases.data?.pages[0]?.totalCount !== undefined && (
          <span className="text-sm text-muted-foreground">
            {t('count', {
              count: purchases.data.pages[0].totalCount,
              defaultValue_one: '{{count}} bill',
              defaultValue_other: '{{count}} bills',
            })}
          </span>
        )}
      </div>
      <QueryState
        query={purchases}
        isEmpty={({ pages }) => !pages[0]?.data.length}
        empty={<NoPurchases />}
      >
        {({ pages }) => <PurchaseRows rows={pages.flatMap((page) => page.data)} />}
      </QueryState>
      {purchases.hasNextPage && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={purchases.isFetchingNextPage}
          onClick={() => void purchases.fetchNextPage()}
        >
          {purchases.isFetchingNextPage ? <Spinner size="sm" /> : t('more', 'Show more')}
        </Button>
      )}
    </div>
  );
};

/** One config's purchases: who they are fetched as, the days, and the bills. */
const ConfigPurchases = ({ ebarimtId }: { ebarimtId: string }) => {
  const canManage = useCan()('integrations.manage');
  const [range, setRange] = useState(thisMonth);

  const link = useQuery({
    ...orpc.ebarimt.purchaseLink.queryOptions({ input: { ebarimtId } }),
    refetchInterval: (query) => (query.state.data?.fetchStatus === 'running' ? 3000 : false),
  });

  return (
    <QueryState query={link}>
      {(data) => (
        <div className="space-y-4">
          <PurchaseLinkSection ebarimtId={ebarimtId} link={data} canManage={canManage} />
          <FetchBar ebarimtId={ebarimtId} link={data} range={range} onRange={setRange} />
          {data && <FetchState link={data} />}
          <PurchaseList ebarimtId={ebarimtId} range={range} link={data} />
        </div>
      )}
    </QueryState>
  );
};

/**
 * The purchases eBarimt holds for a config's company: the receipts and invoices other merchants
 * issued to it, fetched for the days staff pick and kept up to date by fetching again.
 */
export const EbarimtPurchases = ({ configs }: { configs: EbarimtSettings[] }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt.purchases' });

  const [picked, setPicked] = useState(
    () => (configs.find((config) => config.isDefault) ?? configs[0])?.id ?? '',
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t(
          'help',
          'The bills other merchants issued to the company, as eBarimt holds them. Pick the days and fetch: new bills are added and known ones updated.',
        )}
      </p>
      {configs.length > 1 && (
        <Select value={picked} onValueChange={setPicked}>
          <Select.Trigger className="w-72" aria-label={t('config', 'Config')}>
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            {configs.map((config) => (
              <Select.Item key={config.id} value={config.id}>
                {config.name} · {config.companyName}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      )}
      {picked && <ConfigPurchases key={picked} ebarimtId={picked} />}
    </div>
  );
};
