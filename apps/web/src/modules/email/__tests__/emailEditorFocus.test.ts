// @vitest-environment happy-dom
import { Tooltip } from 'erxes-ui';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { EmailEditor } from '../EmailEditor';

let host: HTMLDivElement | undefined;
let root: ReturnType<typeof createRoot> | undefined;

const noop = () => {};

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

describe('expanded email editor focus management', () => {
  it('moves focus into the dialog, wraps Tab inside it, allows portaled menus and restores focus on collapse', () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    act(() =>
      root?.render(
        createElement(
          Tooltip.Provider,
          null,
          createElement('button', { type: 'button', id: 'outside' }, 'Outside'),
          createElement(
            EmailEditor,
            { value: null, onChange: noop, label: 'Message', fields: [] },
            createElement('button', { type: 'button', id: 'action' }, 'Insert data'),
          ),
        ),
      ),
    );

    const expand = host.querySelector<HTMLButtonElement>('button[aria-label="Expand editor"]');

    expect(expand).not.toBeNull();

    act(() => {
      expand?.focus();
      expand?.click();
    });

    const dialog = host.querySelector<HTMLDivElement>('[role="dialog"]');

    const collapse = dialog?.querySelector<HTMLButtonElement>(
      'button[aria-label="Collapse editor"]',
    );

    const action = dialog?.querySelector<HTMLButtonElement>('#action');

    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(collapse);

    // Shift+Tab from first wraps to last inside dialog (never escaping to #outside).
    act(() => {
      collapse?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
      );
    });

    expect(document.activeElement).toBe(action);

    // Tab from last wraps back to first inside dialog.
    act(() => {
      action?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });

    expect(document.activeElement).toBe(collapse);

    // A portaled menu outside the dialog can hold focus and swallow Escape without collapsing.
    const portal = document.createElement('div');
    const portalButton = document.createElement('button');

    portal.setAttribute('role', 'listbox');
    portalButton.type = 'button';
    portal.append(portalButton);
    document.body.append(portal);

    try {
      act(() => {
        portalButton.focus();
        portalButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });

      expect(document.activeElement).toBe(portalButton);
      expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    } finally {
      portal.remove();
    }

    // Pressing Escape once no nested overlay is open collapses and restores focus to Expand editor.
    act(() => {
      collapse?.focus();
      collapse?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(
      host.querySelector<HTMLButtonElement>('button[aria-label="Expand editor"]'),
    );
  });
});
