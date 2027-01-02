import { createElement, memo } from 'react';
import { expect, it, vi } from 'vite-plus/test';
import { parseOnboarding } from './pluginOnboarding';

it('accepts component icons and skips rendered elements before counting goals', () => {
  const icon = memo(() => null);
  const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  try {
    const { goals } = parseOnboarding('store', {
      goals: [
        { key: 'bad', label: 'Invalid', icon: createElement('span') },
        { key: 'one', label: 'First', icon },
        { key: 'two', label: 'Second' },
        { key: 'three', label: 'Third' },
      ],
    });

    expect(goals.map((goal) => goal.key)).toEqual(['one', 'two']);
    expect(goals[0]?.icon).toBe(icon);
    expect(report).toHaveBeenCalled();
  } finally {
    report.mockRestore();
  }
});
