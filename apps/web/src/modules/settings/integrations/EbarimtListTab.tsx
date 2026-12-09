import { IconTrash } from '@tabler/icons-react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button, Empty, useConfirm } from 'erxes-ui';
import type { ReactNode } from 'react';
import { QueryState } from '~/components/QueryState';

/** An eBarimt tab that lists records: what they do, the add button, and the list. */
export const EbarimtListTab = <T extends { id: string }>({
  help,
  add,
  empty,
  query,
  children,
}: {
  help: string;
  add: ReactNode;
  empty: string;
  query: UseQueryResult<{ data: T[] }>;
  /** The rows of the list. */
  children: (items: T[]) => ReactNode;
}) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-start gap-4">
      <p className="min-w-0 flex-1 text-sm text-muted-foreground">{help}</p>
      {add}
    </div>
    <QueryState
      query={query}
      isEmpty={({ data }) => !data.length}
      empty={
        <Empty size="sm" variant="outline">
          <Empty.Description>{empty}</Empty.Description>
        </Empty>
      }
    >
      {({ data }) => <ul className="divide-y rounded-lg border">{children(data)}</ul>}
    </QueryState>
  </div>
);

/** A row's remove button: it asks first. */
export const RemoveButton = ({
  label,
  confirmMessage,
  pending,
  onRemove,
}: {
  label: string;
  confirmMessage: string;
  pending: boolean;
  onRemove: () => void;
}) => {
  const { confirm } = useConfirm();

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      disabled={pending}
      onClick={() => void confirm({ message: confirmMessage }).then(onRemove)}
    >
      <IconTrash />
    </Button>
  );
};
