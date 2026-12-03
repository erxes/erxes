import { ContextMenu as ContextMenuPrimitive } from '@base-ui/react/context-menu';
import { Menu as MenuPrimitive } from '@base-ui/react/menu';

import { cn } from '../lib/utils';
import { DropdownMenu, MenuPopup, type MenuPopupProps, popupAnimation } from './dropdown-menu';

/** Arrow keys stop at the first and last item, as they did under Radix. */
const ContextMenuRoot = ({ loopFocus = false, ...props }: ContextMenuPrimitive.Root.Props) => (
  <ContextMenuPrimitive.Root loopFocus={loopFocus} {...props} />
);

/** Opens beside the pointer, where Radix put it. */
const ContextMenuContent = ({
  className,
  side = 'right',
  sideOffset = 2,
  align = 'start',
  ...props
}: MenuPopupProps) => (
  <MenuPopup
    side={side}
    sideOffset={sideOffset}
    align={align}
    className={cn(
      'min-w-40 overflow-hidden rounded-lg bg-background p-1 shadow-lg outline-hidden',
      popupAnimation,
      className,
    )}
    {...props}
  />
);

/** A menu that opens on right-click, beside the pointer. */
export const ContextMenu = Object.assign(ContextMenuRoot, {
  Trigger: ContextMenuPrimitive.Trigger,
  Content: ContextMenuContent,
  Item: DropdownMenu.Item,
  Group: MenuPrimitive.Group,
  Label: DropdownMenu.Label,
  Separator: DropdownMenu.Separator,
  Shortcut: DropdownMenu.Shortcut,
});
