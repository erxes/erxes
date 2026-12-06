import {
  MSD_SYNC_ACTIONS_OF,
  type MsdCheck,
  type MsdCheckRow,
  type MsdSyncAction,
  type MsdSyncKind,
} from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconRefresh, IconScan } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, Empty, Spinner, ToggleGroup, useConfirm, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** The values a kind's rows show, after the code and the name. */
const COLUMNS: Record<MsdSyncKind, string[]> = {
  products: ['kind', 'unit', 'price', 'category'],
  categories: ['parent'],
  prices: ['price'],
  customers: ['type', 'phone', 'email'],
};

const ACTIONS: MsdSyncAction[] = ['create', 'update', 'delete'];

const shown = (value: string | number | null | undefined) =>
  value === null || value === undefined || value === '' ? '—' : String(value);

/** A row's value: Microsoft Dynamics', erxes' when there is no Microsoft Dynamics row, both when they differ. */
const Value = ({ row, field }: { row: MsdCheckRow; field: string }) => {
  const msd = row.msd?.[field];
  const erxes = row.erxes?.[field];

  if (!row.msd) return <span>{shown(erxes)}</span>;

  if (!row.erxes || erxes === undefined || erxes === msd) return <span>{shown(msd)}</span>;

  return (
    <span>
      <span className="text-muted-foreground line-through">{shown(erxes)}</span> → {shown(msd)}
    </span>
  );
};

const RowsTable = ({
  kind,
  rows,
  picked,
  onPick,
}: {
  kind: MsdSyncKind;
  rows: MsdCheckRow[];
  picked: Set<string>;
  onPick: (next: Set<string>) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });
  const all = rows.length > 0 && rows.every((row) => picked.has(row.code));

  const toggle = (code: string, on: boolean) => {
    const next = new Set(picked);

    if (on) next.add(code);
    else next.delete(code);

    onPick(next);
  };

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="w-9 px-3 py-2">
              <Checkbox
                aria-label={t('pick-all', 'Pick every row')}
                checked={all}
                onCheckedChange={(on) =>
                  onPick(on ? new Set(rows.map((row) => row.code)) : new Set())
                }
              />
            </th>
            <th className="px-3 py-2 font-medium">{t('column.code', 'Code')}</th>
            <th className="px-3 py-2 font-medium">{t('column.name', 'Name')}</th>
            {COLUMNS[kind].map((field) => (
              <th key={field} className="px-3 py-2 font-medium">
                {t(`column.${field}`, field)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.code} className="border-b last:border-0 hover:bg-accent/50">
              <td className="px-3 py-2">
                <Checkbox
                  aria-label={t('pick', 'Pick {{code}}', { code: row.code })}
                  checked={picked.has(row.code)}
                  onCheckedChange={(on) => toggle(row.code, on)}
                />
              </td>
              <td className="px-3 py-2 font-mono text-xs">{row.code}</td>
              <td className="px-3 py-2">
                {row.msd?.name === undefined && row.erxes?.name === undefined ? (
                  row.name
                ) : (
                  <Value row={row} field="name" />
                )}
              </td>
              {COLUMNS[kind].map((field) => (
                <td key={field} className="px-3 py-2">
                  <Value row={row} field={field} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** Rows per sync request: one request reads the whole page again, then syncs its rows one by one. */
const BATCH = 500;

type SyncResult = Awaited<ReturnType<typeof orpc.msdynamics.sync.call>>;

/**
 * Syncs the picked rows a batch at a time, one batch after another, so a whole
 * catalog stays under the request's limit and each request stays short.
 */
const syncInBatches = async (
  kind: MsdSyncKind,
  action: MsdSyncAction,
  codes: string[],
  sum: SyncResult = { done: 0, failed: [] },
): Promise<SyncResult> => {
  if (!codes.length) return sum;

  const next = await orpc.msdynamics.sync.call({ kind, action, codes: codes.slice(0, BATCH) });

  return syncInBatches(kind, action, codes.slice(BATCH), {
    done: sum.done + next.done,
    failed: [...sum.failed, ...next.failed],
  });
};

/** Which actions a kind's check offers: prices only change, customers are never deleted. */
const actionsOf = (kind: MsdSyncKind): readonly MsdSyncAction[] => MSD_SYNC_ACTIONS_OF[kind];

/** A check page's state: the last check, the action shown, the rows picked; and Check and Sync. */
const useMsdCheck = (kind: MsdSyncKind) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const client = useQueryClient();
  const [result, setResult] = useState<MsdCheck | null>(null);
  const [action, setAction] = useState<MsdSyncAction>(() => actionsOf(kind)[0] ?? 'create');
  const [picked, setPicked] = useState<Set<string>>(() => new Set());

  const failed = (error: Error) =>
    toast({
      variant: 'destructive',
      title: t('failed', 'Microsoft Dynamics could not be reached'),
      description: messageOf(error),
    });

  const check = useMutation(
    orpc.msdynamics.check.mutationOptions({
      onSuccess: (data) => {
        setResult(data);
        setPicked(new Set());
      },
      onError: failed,
    }),
  );

  const sync = useMutation({
    mutationFn: (codes: string[]) => syncInBatches(kind, action, codes),
    onSuccess: ({ done, failed: rows }) => {
      toast({
        variant: rows.length ? 'destructive' : 'default',
        title: t('synced', '{{count}} synced', { count: done }),
        ...(rows.length && {
          description: rows
            .slice(0, 5)
            .map(({ code, error }) => `${code}: ${error}`)
            .join('\n'),
        }),
      });
    },
    onError: failed,
    // A batch that failed midway still synced the ones before it.
    onSettled: () => {
      void client.invalidateQueries({ queryKey: orpc.msdynamics.history.key() });
      check.mutate({ kind });
    },
  });

  const pickAction = (next: MsdSyncAction) => {
    setAction(next);
    setPicked(new Set());
  };

  /** Syncs the picked rows; a delete asks first, since a picked row may not come from Microsoft Dynamics. */
  const syncPicked = () => {
    const codes = [...picked];

    if (action !== 'delete') return sync.mutate(codes);

    void confirm({
      message: t(
        'delete-confirm',
        'Delete {{count}} in erxes? Products are archived and categories removed, whether or not they came from Microsoft Dynamics.',
        { count: codes.length },
      ),
      options: { variants: { ok: 'destructive' } },
    }).then(() => sync.mutate(codes));
  };

  return { result, action, pickAction, picked, setPicked, check, sync, syncPicked };
};

/**
 * One of 3.x's check pages: Check compares Microsoft Dynamics with erxes, the
 * rows to create, update or delete are picked, and Sync does that to them.
 */
export const MsdCheckTab = ({ kind }: { kind: MsdSyncKind }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });

  const { result, action, pickAction, picked, setPicked, check, sync, syncPicked } =
    useMsdCheck(kind);

  const rows = result?.[action] ?? [];
  const busy = check.isPending || sync.isPending;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          variant="outline"
          size="sm"
          aria-label={t('action', 'What to sync')}
          value={[action]}
          onValueChange={([next]) => {
            const found = ACTIONS.find((item) => item === next);

            if (found) pickAction(found);
          }}
        >
          {actionsOf(kind).map((item) => (
            <ToggleGroup.Item key={item} value={item}>
              {t(`action.${item}`, item)} ({result?.[item].length ?? 0})
            </ToggleGroup.Item>
          ))}
        </ToggleGroup>
        {result && (
          <span className="text-xs text-muted-foreground">
            {t('matched', '{{count}} match', { count: result.matched })}
          </span>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" disabled={busy} onClick={() => check.mutate({ kind })}>
            {check.isPending ? <Spinner size="sm" /> : <IconScan />}
            {t('check', 'Check')}
          </Button>
          <Button disabled={!picked.size || busy} onClick={syncPicked}>
            {sync.isPending ? <Spinner size="sm" /> : <IconRefresh />}
            {t('sync', 'Sync {{count}}', { count: picked.size })}
          </Button>
        </div>
      </div>
      {!result ? (
        <Empty>
          <Empty.Header>
            <Empty.Title>{t('not-checked', 'Not checked yet')}</Empty.Title>
            <Empty.Description>
              {t('not-checked-description', 'Check to compare Microsoft Dynamics with erxes.')}
            </Empty.Description>
          </Empty.Header>
        </Empty>
      ) : rows.length ? (
        <RowsTable kind={kind} rows={rows} picked={picked} onPick={setPicked} />
      ) : (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          {t('nothing', 'Nothing to {{action}}.', { action: t(`action.${action}`, action) })}
        </p>
      )}
    </div>
  );
};
