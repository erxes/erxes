import type { AgentMemory } from '@erxes/core-contract/agentMemory';
import { IconBrain, IconPencil, IconPlus, IconTrash, IconUser } from '@tabler/icons-react';
import { Badge, Button, Empty } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '~/components/Segmented';

const FILTERS = ['all', 'general', 'customers'] as const;

type Filter = (typeof FILTERS)[number];

const EXAMPLES = [
  ['example-language', 'Reply in Mongolian'],
  ['example-brief', 'Keep answers brief'],
  ['example-currency', 'Quote prices in MNT'],
] as const;

export const MemoryEmpty = ({
  busy,
  onPick,
}: {
  busy: boolean;
  onPick: (content: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <Empty variant="outline" size="sm">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconBrain />
        </Empty.Media>
        <Empty.Title>{t('memory-empty', 'Nothing remembered yet')}</Empty.Title>
      </Empty.Header>
      <Empty.Content>
        <div className="flex flex-wrap justify-center gap-2">
          {EXAMPLES.map(([key, fallback]) => (
            <Button
              key={key}
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onPick(t(key, fallback))}
            >
              <IconPlus />
              {t(key, fallback)}
            </Button>
          ))}
        </div>
      </Empty.Content>
    </Empty>
  );
};

const MemoryRow = ({
  memory,
  busy,
  onEdit,
  onRemove,
}: {
  memory: AgentMemory;
  busy: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const auto = memory.source === 'agent';

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="muted" size="sm">
            <code>{memory.key}</code>
          </Badge>
          <Badge variant={auto ? 'info' : 'secondary'} size="sm">
            {auto ? t('auto', 'Auto') : t('manual', 'Manual')}
          </Badge>
          {memory.customerId && (
            <Badge variant="warning" size="sm">
              <IconUser />
              {memory.customerName ?? t('customer', 'Customer')}
            </Badge>
          )}
        </div>
        <p className="text-sm break-words">{memory.content}</p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        disabled={busy}
        aria-label={t('edit', 'Edit')}
        onClick={onEdit}
      >
        <IconPencil />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        disabled={busy}
        aria-label={t('delete', 'Delete')}
        onClick={onRemove}
      >
        <IconTrash />
      </Button>
    </li>
  );
};

const shownBy = (filter: Filter) => (memory: AgentMemory) =>
  filter === 'all' || (filter === 'general') === (memory.customerId === null);

export const MemoryList = ({
  rows,
  busy,
  onEdit,
  onRemove,
}: {
  rows: AgentMemory[];
  busy: boolean;
  onEdit: (memory: AgentMemory) => void;
  onRemove: (memory: AgentMemory) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const [filter, setFilter] = useState<Filter>('all');
  const perCustomer = rows.some((row) => row.customerId !== null);

  const labels = {
    all: t('filter-all', 'All'),
    general: t('filter-general', 'General'),
    customers: t('filter-customers', 'Customers'),
  };

  return (
    <div className="flex flex-col gap-3">
      {perCustomer && (
        <Segmented
          label={t('filter', 'Show')}
          value={filter}
          onChange={setFilter}
          className="max-w-sm"
          options={FILTERS.map((value) => ({ value, label: labels[value] }))}
        />
      )}
      <ul className="divide-y rounded-lg border">
        {rows.filter(shownBy(perCustomer ? filter : 'all')).map((memory) => (
          <MemoryRow
            key={memory.id}
            memory={memory}
            busy={busy}
            onEdit={() => onEdit(memory)}
            onRemove={() => onRemove(memory)}
          />
        ))}
      </ul>
    </div>
  );
};
