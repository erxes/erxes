import { createContext, useContext } from 'react';

/** Where the top bar's tooltips and menus open: away from the frame edge the bar sits on. */
export type CoreTabSide = 'top' | 'bottom' | 'left' | 'right';

export const CoreTabSideContext = createContext<CoreTabSide>('bottom');

export const useCoreTabSide = () => useContext(CoreTabSideContext);

/** The bar is a rail down the side of the frame (the sidebar layout): tabs stack, icons only. */
export const useCoreTabVertical = () => {
  const side = useCoreTabSide();

  return side === 'left' || side === 'right';
};
