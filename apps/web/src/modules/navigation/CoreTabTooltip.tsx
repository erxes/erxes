import { Tooltip } from 'erxes-ui';
import type { ReactElement } from 'react';
import { useCoreTabSide } from './coreTabSide';

/** The hover label every top bar icon shows, opening away from the frame edge. */
export const CoreTabTooltip = ({ label, children }: { label: string; children: ReactElement }) => {
  const side = useCoreTabSide();

  return (
    <Tooltip>
      <Tooltip.Trigger render={children} />
      <Tooltip.Content side={side}>{label}</Tooltip.Content>
    </Tooltip>
  );
};
