import { describe, expect, it } from 'vite-plus/test';
import { fitTabs } from '../useTabFit';

describe('fitTabs', () => {
  it('shows every tab that fits', () => {
    expect(fitTabs([100, 100, 100], 400, false)).toEqual({ count: 3, compact: false });
  });

  it('drops icons when that lets every tab fit', () => {
    // 308 px with icons, 218 px without.
    expect(fitTabs([100, 100, 100], 220, false)).toEqual({ count: 3, compact: true });
  });

  it('leaves room for the More button, and drops icons to show more tabs beside it', () => {
    // 330 - 96 for More: three tabs of 70 px without icons, two of 100 px with them.
    expect(fitTabs([100, 100, 100, 100], 330, true)).toEqual({ count: 3, compact: true });
  });

  it('always shows at least one tab', () => {
    expect(fitTabs([300], 100, true)).toEqual({ count: 1, compact: true });
  });
});
