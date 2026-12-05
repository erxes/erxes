import { Collapsible as CollapsiblePrimitive } from '@base-ui/react/collapsible';
import React from 'react';
import { cn } from 'erxes-ui/lib/utils';
import { IconCaretDownFilled } from '@tabler/icons-react';

const TriggerIcon = ({ className, ...props }: React.ComponentProps<typeof IconCaretDownFilled>) => (
  <IconCaretDownFilled
    className={cn(
      '-rotate-90 transition-transform duration-100 in-data-panel-open:rotate-0',
      className,
    )}
    {...props}
  />
);

const Panel = ({ className, ...props }: CollapsiblePrimitive.Panel.Props) => (
  <CollapsiblePrimitive.Panel
    className={(state) =>
      cn(
        'h-(--collapsible-panel-height) overflow-hidden transition-all duration-200 ease-out data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none',
        typeof className === 'function' ? className(state) : className,
      )
    }
    {...props}
  />
);

/** One section that folds open and shut, with a caret icon for its trigger. */
export const Collapsible = Object.assign(CollapsiblePrimitive.Root, {
  Trigger: CollapsiblePrimitive.Trigger,
  TriggerIcon: TriggerIcon,
  Panel,
});
