import { expect, it } from 'vite-plus/test';
import { reportEnd } from './reportRange';

it('includes the entire current minute across a year boundary', () => {
  const midnight = Date.UTC(2027, 0, 1);
  expect(reportEnd(midnight - 60000)).toBe(midnight);
  expect(reportEnd(midnight - 1)).toBe(midnight);
  expect(reportEnd(midnight)).toBe(midnight + 60000);
});
