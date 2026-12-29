import { expect, it } from 'vite-plus/test';
import { activeTabOf, parseQuarterToken, parseHalfToken, yearsAround } from './dateTokens';

it.each([
  ['2026-half-2', 'halfYear'],
  ['2026-quarter-4', 'quarter'],
  ['2026-Mar', 'month'],
  ['2026-y', 'year'],
  ['today', 'day'],
  ['2026-01-01,2026-12-31', 'day'],
])('reopens %s on the %s tab', (value, tab) => {
  expect(activeTabOf(value)).toBe(tab);
});

it('rejects periods outside the calendar year', () => {
  expect(parseQuarterToken('2026-quarter-4')).toEqual({ year: 2026, quarter: 4 });
  expect(parseQuarterToken('2026-quarter-5')).toBeNull();
  expect(parseHalfToken('2026-half-2')).toEqual({ year: 2026, half: 2 });
  expect(parseHalfToken('2026-half-0')).toBeNull();
});

it('offers seven past years and five future years', () => {
  const years = yearsAround(new Date(2026, 0, 1));
  expect(years).toHaveLength(13);
  expect(years.at(0)).toBe(2019);
  expect(years.at(-1)).toBe(2031);
});
