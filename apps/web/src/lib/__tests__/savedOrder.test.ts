import { describe, expect, it } from 'vite-plus/test';
import { moveInSaved, sortBySaved } from '../savedOrder';

const id = (value: string) => value;

describe('sortBySaved', () => {
  it('keeps the given order when nothing is saved', () => {
    expect(sortBySaved([], ['xy', 'stark', 'wayne'], id)).toEqual(['xy', 'stark', 'wayne']);
  });

  it('puts saved ids first, in the saved order, and new ones after in their own order', () => {
    expect(sortBySaved(['wayne', 'xy'], ['xy', 'tyrell', 'stark', 'wayne'], id)).toEqual([
      'wayne',
      'xy',
      'tyrell',
      'stark',
    ]);
  });
});

describe('moveInSaved', () => {
  it('moves the dragged id onto the drop target', () => {
    expect(moveInSaved([], ['xy', 'stark', 'wayne'], 'wayne', 'xy')).toEqual([
      'wayne',
      'xy',
      'stark',
    ]);
  });

  it('keeps saved ids this record does not show after the shown ones', () => {
    expect(moveInSaved(['tyrell', 'xy', 'stark'], ['xy', 'stark'], 'stark', 'xy')).toEqual([
      'stark',
      'xy',
      'tyrell',
    ]);
  });

  it('sorts back to what was dropped', () => {
    const shown = ['xy', 'stark', 'wayne'];
    const order = moveInSaved([], shown, 'xy', 'wayne');

    expect(sortBySaved(order, shown, id)).toEqual(['stark', 'wayne', 'xy']);
  });
});
