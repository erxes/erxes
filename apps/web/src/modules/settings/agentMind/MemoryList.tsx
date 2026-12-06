import type { AgentMemory } from '@erxes/core-contract/agentMemory';
import { IconBrain, IconPlus, IconUser } from '@tabler/icons-react';
import { Badge, Button, Empty } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '~/components/Segmented';
import { AuthorBadge, MindCard, MindIcon, RowActions } from './mindParts';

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
              variant="secondary"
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

  return (
    <MindCard>
      <MindIcon icon={memory.customerId ? IconUser : IconBrain} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm break-words">{memory.content}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <code className="truncate text-xs text-muted-foreground">{memory.key}</code>
          <AuthorBadge auto={memory.source === 'agent'} />
          {memory.customerId && (
            <Badge variant="warning" size="sm">
              {memory.customerName ?? t('customer', 'Customer')}
            </Badge>
          )}
        </div>
      </div>
      <RowActions editable busy={busy} onOpen={onEdit} onRemove={onRemove} />
    </MindCard>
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
      <ul className="flex flex-col gap-2">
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
