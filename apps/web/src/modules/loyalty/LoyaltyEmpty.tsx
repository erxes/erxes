import type { Icon } from '@tabler/icons-react';
import { Empty } from 'erxes-ui';
import type { ReactNode } from 'react';

/**
 * What a loyalty screen shows with nothing in it: what would be here, and what to do next, with
 * the action that does it when the member may.
 */
export const LoyaltyEmpty = ({
  icon: EmptyIcon,
  title,
  description,
  action,
  size,
}: {
  icon: Icon;
  title: string;
  description?: string;
  action?: ReactNode;
  /** `sm` inside a record's tab. */
  size?: 'sm';
}) => (
  <Empty size={size}>
    <Empty.Header>
      <Empty.Media variant="icon">
        <EmptyIcon />
      </Empty.Media>
      <Empty.Title>{title}</Empty.Title>
      {description && <Empty.Description>{description}</Empty.Description>}
    </Empty.Header>
    {action && <Empty.Content>{action}</Empty.Content>}
  </Empty>
);
