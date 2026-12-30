// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vite-plus/test';
import { PanelExpansionContext, usePanelExpanded } from './panelExpansion';
import { useSaveOnLeave } from './useSaveOnLeave';

const Status = () => (usePanelExpanded() ? 'expanded' : 'compact');

it('uses the compact layout outside a host and follows changes inside it', () => {
  const host = document.createElement('div');
  const root = createRoot(host);

  try {
    act(() => root.render(createElement(Status)));
    expect(host.textContent).toBe('compact');

    for (const expanded of [true, false]) {
      act(() =>
        root.render(
          createElement(
            PanelExpansionContext.Provider,
            { value: { expanded } },
            createElement(Status),
          ),
        ),
      );
      expect(host.textContent).toBe(expanded ? 'expanded' : 'compact');
    }
  } finally {
    act(() => root.unmount());
  }
});

it('saves a focused edit once on exit and a late edit immediately', () => {
  const saved: string[] = [];
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);

  const Editor = () => {
    const { containerRef, onChange } = useSaveOnLeave({
      value: '',
      onSave: (value) => saved.push(value),
    });

    return createElement('div', {
      ref: containerRef,
      tabIndex: 0,
      onInput: (event: React.SyntheticEvent<HTMLDivElement>) =>
        onChange(event.currentTarget.textContent ?? ''),
    });
  };

  try {
    act(() => root.render(createElement(Editor)));
    const field = host.querySelector('div');

    if (!field) throw new Error('Missing editor');
    field.focus();
    field.textContent = 'draft';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(saved).toEqual([]);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    field.blur();
    document.body.dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(saved).toEqual(['draft']);
    field.textContent = 'upload complete';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(saved).toEqual(['draft', 'upload complete']);
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
