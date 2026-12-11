import type { Box } from './targetBoxes';

export interface Size {
  width: number;
  height: number;
}

export type Side = 'top' | 'bottom' | 'left' | 'right';

export interface Arrow {
  side: Side;
  offset: number;
}

export interface Placement {
  x: number;
  y: number;
  arrow: Arrow | null;
}

export const CARD_WIDTH = 320;

export const CARD_GAP = 14;

const EDGE = 12;

const ARROW_EDGE = 20;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

const middle = (start: number, length: number, limit: number) =>
  (clamp(start, 0, limit) + clamp(start + length, 0, limit)) / 2;

const SIDES: Side[] = ['bottom', 'top', 'right', 'left'];

export const placeCard = (target: Box, card: Size, view: Size): Placement => {
  const right = target.left + target.width;
  const bottom = target.top + target.height;
  const centerX = middle(target.left, target.width, view.width);
  const centerY = middle(target.top, target.height, view.height);
  const inX = clamp(centerX - card.width / 2, EDGE, view.width - card.width - EDGE);
  const inY = clamp(centerY - card.height / 2, EDGE, view.height - card.height - EDGE);

  const room: Record<Side, number> = {
    bottom: view.height - bottom - card.height,
    top: target.top - card.height,
    right: view.width - right - card.width,
    left: target.left - card.width,
  };

  const side = SIDES.find((each) => room[each] >= CARD_GAP + EDGE);

  if (!side) return { x: inX, y: view.height - card.height - EDGE, arrow: null };

  const spots: Record<Side, { x: number; y: number }> = {
    bottom: { x: inX, y: bottom + CARD_GAP },
    top: { x: inX, y: target.top - card.height - CARD_GAP },
    right: { x: right + CARD_GAP, y: inY },
    left: { x: target.left - card.width - CARD_GAP, y: inY },
  };

  const { x, y } = spots[side];
  const upright = side === 'top' || side === 'bottom';
  const along = upright ? centerX - x : centerY - y;
  const length = upright ? card.width : card.height;

  return {
    x: Math.round(x),
    y: Math.round(y),
    arrow: { side, offset: Math.round(clamp(along, ARROW_EDGE, length - ARROW_EDGE)) },
  };
};
