import type { LoyaltyProgram } from '@erxes/core-contract';
import {
  IconApps,
  IconArchive,
  IconAward,
  IconCoin,
  IconHourglass,
  IconStairsUp,
  type Icon,
} from '@tabler/icons-react';
import {
  Badge,
  RecordTable,
  RecordTableInlineCell,
  type RecordTableColumnDef,
  useMoney,
} from 'erxes-ui';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';
import { pluginTitle, useInstalledPlugins } from '~/modules/products/useCatalogContext';
import { type LoyaltyT, useLoyaltyT } from '../i18n';

type Column = RecordTableColumnDef<LoyaltyProgram>;

const head = (icon: Icon, label: string) => () => (
  <RecordTable.InlineHead icon={icon} label={label} />
);

/** A cell's text, or what it lacks in muted words. */
const Text = ({ value, none }: { value: string; none: string }) =>
  value ? (
    <RecordTableInlineCell>
      <span className="truncate">{value}</span>
    </RecordTableInlineCell>
  ) : (
    <RecordTableInlineCell variant="muted">{none}</RecordTableInlineCell>
  );

/** The programme's name, opening its page. */
const NameCell = ({ program }: { program: LoyaltyProgram }) => (
  <RecordTableInlineCell>
    <Link
      to={paths.settings.loyaltyProgramOf(program.id)}
      className="truncate font-medium hover:underline"
    >
      {program.name}
    </Link>
  </RecordTableInlineCell>
);

/** What one point pays, in the organisation's currency. */
const PointValueCell = ({ value }: { value: number }) => {
  const money = useMoney();
  const { currency } = useSession().organization;

  return <RecordTableInlineCell>{money(value, currency)}</RecordTableInlineCell>;
};

const PluginsCell = ({ names }: { names: string[] }) => {
  const t = useLoyaltyT();
  const { plugins } = useInstalledPlugins();

  return (
    <Text
      value={names.map((name) => pluginTitle(plugins, name)).join(', ')}
      none={t('programs.none')}
    />
  );
};

const StatusCell = ({ archived }: { archived: boolean }) => {
  const t = useLoyaltyT();

  return (
    <RecordTableInlineCell>
      {archived ? (
        <Badge variant="secondary">{t('programs.archived')}</Badge>
      ) : (
        <Badge variant="success">{t('programs.active')}</Badge>
      )}
    </RecordTableInlineCell>
  );
};

/** The programmes table's columns: what a point pays, expiry, tiers, plugins and whether it is live. */
export const programColumns = (t: LoyaltyT): Column[] => [
  {
    id: 'name',
    accessorKey: 'name',
    header: head(IconAward, t('programs.name')),
    cell: ({ row }) => <NameCell program={row.original} />,
    size: 220,
  },
  {
    id: 'pointValue',
    header: head(IconCoin, t('programs.point-value')),
    cell: ({ row }) => <PointValueCell value={row.original.pointValue} />,
    size: 140,
  },
  {
    id: 'expiry',
    header: head(IconHourglass, t('programs.expiry')),
    cell: ({ row }) => {
      const months = row.original.expiryMonths;

      return (
        <Text
          value={months === null ? '' : t('programs.after', { count: months })}
          none={t('programs.never')}
        />
      );
    },
    size: 150,
  },
  {
    id: 'tiers',
    header: head(IconStairsUp, t('programs.tiers')),
    cell: ({ row }) => (
      <Text
        value={row.original.tiers.map((tier) => tier.name).join(' → ')}
        none={t('programs.none')}
      />
    ),
    size: 220,
  },
  {
    id: 'plugins',
    header: head(IconApps, t('programs.plugins')),
    cell: ({ row }) => <PluginsCell names={row.original.plugins} />,
    size: 200,
  },
  {
    id: 'status',
    header: head(IconArchive, t('programs.status')),
    cell: ({ row }) => <StatusCell archived={row.original.archivedAt !== null} />,
    size: 120,
  },
];
