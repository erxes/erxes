import { describe, expect, it } from 'vite-plus/test';
import { columnsFor } from '../useRecordColumns';

describe('a record page’s columns', () => {
  it.each([
    [390, 1],
    [767, 1],
    [768, 2],
    [1199, 2],
    [1200, 3],
    [1920, 3],
  ])('are, %i pixels wide, %i', (width, columns) => {
    expect(columnsFor(width)).toBe(columns);
  });
});
