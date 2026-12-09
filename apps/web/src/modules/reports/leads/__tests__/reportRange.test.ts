import { describe, expect, it } from 'vite-plus/test';
import { reportEnd } from '../reportRange';

describe('reportEnd', () => {
  it('ends at the end of the current minute, so this minute counts', () => {
    const at = Date.UTC(2026, 11, 8, 10, 15, 42, 500);

    expect(reportEnd(at)).toBe(Date.UTC(2026, 11, 8, 10, 16, 0, 0));
  });

  it('is the same for every moment of a minute, so tiles share one report', () => {
    expect(reportEnd(Date.UTC(2026, 11, 8, 10, 15, 0, 0))).toBe(
      reportEnd(Date.UTC(2026, 11, 8, 10, 15, 59, 999)),
    );
  });
});
