import { expect, it } from 'vite-plus/test';
import { clampWidth } from './resizeDrag';

it.each([
  [200, 600, 320],
  [405.5, 600, 405.5],
  [601, 600, 600],
  [360, 280, 280],
])('fits a %s px panel within %s px', (width, max, expected) => {
  expect(clampWidth(width, max)).toBe(expected);
});
