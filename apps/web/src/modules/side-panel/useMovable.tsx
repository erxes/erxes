import { type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';

const createHolder = () => {
  const holder = document.createElement('div');

  holder.className = 'contents';

  return holder;
};

/**
 * Content that moves between two spots of a layout without starting over, so a form open in it
 * keeps what was typed. Render `content` once, always, and `place` in the spot of the moment.
 */
export const useMovable = (children: ReactNode) => {
  const [holder] = useState(createHolder);

  const attach = (spot: HTMLDivElement | null) => {
    // Attached again it would lose the focus inside.
    if (spot && holder.parentNode !== spot) spot.append(holder);
  };

  return {
    content: createPortal(children, holder),
    place: <div ref={attach} className="contents" />,
  } as const;
};
