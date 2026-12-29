import type { Icon } from '@tabler/icons-react';
import { Button, useFormat } from 'erxes-ui';
import type { ReactNode } from 'react';

/** One view in a page's or dialog's own sidebar, with how many it lists. */
export const ViewButton = ({
  icon: ViewIcon,
  selected,
  count,
  onClick,
  children,
}: {
  icon?: Icon;
  selected: boolean;
  count?: number;
  onClick: () => void;
  children: ReactNode;
}) => {
  const { number } = useFormat();

  return (
    <Button variant="ghost" selected={selected} className="w-full justify-start" onClick={onClick}>
      {ViewIcon && <ViewIcon aria-hidden />}
      <span className="min-w-0 truncate">{children}</span>
      {count !== undefined && (
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
          {number(count)}
        </span>
      )}
    </Button>
  );
};
