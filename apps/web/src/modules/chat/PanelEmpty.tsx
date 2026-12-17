import { Empty } from 'erxes-ui';
import type { ReactNode } from 'react';

/** An empty tab of a conversation's details: its mark, what's missing and how to add it. */
export const PanelEmpty = ({
  icon,
  title,
  hint,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
}) => (
  <Empty>
    <Empty.Header>
      <Empty.Media variant="icon">{icon}</Empty.Media>
      <Empty.Title>{title}</Empty.Title>
      <Empty.Description>{hint}</Empty.Description>
    </Empty.Header>
  </Empty>
);
