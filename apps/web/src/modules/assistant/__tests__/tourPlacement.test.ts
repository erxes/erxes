import { describe, expect, it } from 'vite-plus/test';
import { placeCard } from '../tourPlacement';

const VIEW = { width: 1280, height: 800 };

const CARD = { width: 320, height: 140 };

const target = (left: number, top: number, width = 100, height = 30) => ({
  name: 'target',
  left,
  top,
  width,
  height,
});

const tip = (box: ReturnType<typeof target>) => {
  const { x, y, arrow } = placeCard(box, CARD, VIEW);

  if (!arrow) return null;

  return arrow.side === 'top' || arrow.side === 'bottom' ? x + arrow.offset : y + arrow.offset;
};

describe('where a tour puts its card', () => {
  it.each([
    ['below, with room there', target(600, 100), 'bottom'],
    ['above a target at the foot of the screen', target(600, 750), 'top'],
    ['right of a tall target at the left', target(0, 40, 240, 740), 'right'],
    ['left of a tall target at the right', target(1000, 40, 280, 740), 'left'],
  ])('is %s', (_, box, side) => {
    expect(placeCard(box, CARD, VIEW).arrow?.side).toBe(side);
  });

  it.each([
    ['in the top left corner', target(0, 0, 28, 28)],
    ['in the top right corner', target(1252, 0, 28, 28)],
    ['in the bottom right corner', target(1252, 772, 28, 28)],
  ])('stays on the screen and clear of a target %s', (_, box) => {
    const { x, y } = placeCard(box, CARD, VIEW);

    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + CARD.width).toBeLessThanOrEqual(VIEW.width);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y + CARD.height).toBeLessThanOrEqual(VIEW.height);
    expect(y >= box.top + box.height || y + CARD.height <= box.top).toBe(true);
  });

  it('points its arrow at the middle of the target', () => {
    expect(tip(target(600, 100))).toBe(650);
    expect(tip(target(0, 40, 240, 740))).toBe(410);
    expect(tip(target(1180, 100, 80, 30))).toBe(1220);
  });

  it('has no arrow over a target that fills the screen', () => {
    expect(placeCard(target(0, 0, 1280, 800), CARD, VIEW).arrow).toBeNull();
  });
});
