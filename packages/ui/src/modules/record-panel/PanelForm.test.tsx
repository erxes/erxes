// @vitest-environment happy-dom
import { act, useState } from 'react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { Combobox } from '../../components/combobox';
import { Input } from '../../components/input';
import { Popover } from '../../components/popover';
import { Select } from '../../components/select';
import { setupDomRender } from '../../lib/render-in-dom';
import { Editor } from '../blocks/components/Editor';
import { PanelFormLayout, PanelFormMore, PanelFormRow } from './PanelForm';
import { PanelExpansionContext } from './panelExpansion';

const render = setupDomRender();

/** A required editor whose row gets an error when Save is pressed. */
const Checked = () => {
  const [error, setError] = useState<string>();

  return (
    <>
      <PanelFormRow label="Description" required error={error}>
        <Editor onChange={() => undefined} />
      </PanelFormRow>
      <button type="button" onClick={() => setError('Enter a description')}>
        Save
      </button>
    </>
  );
};

const switchRow = (props: { error?: string; hint?: string }) => (
  <PanelFormRow label="Open in a new tab" htmlFor="new-tab" {...props}>
    <input id="new-tab" type="checkbox" />
  </PanelFormRow>
);

/** Whether the row's label is cut at two lines. */
const labelClamped = (container: HTMLElement) =>
  container.querySelector('label span span')?.classList.contains('line-clamp-2');

describe('PanelFormRow', () => {
  it('names its control by the label, so a click on the label reaches it', () => {
    const container = render(switchRow({}));
    const box = container.querySelector<HTMLInputElement>('#new-tab');

    act(() => container.querySelector('label')?.click());

    expect(box?.checked).toBe(true);
    expect(container.querySelector('label')?.textContent).toBe('Open in a new tab');
  });

  it('shows its hint under the control, and the error instead once there is one', () => {
    const hinted = render(switchRow({ hint: 'Such as main or footer.' }));

    expect(hinted.textContent).toContain('Such as main or footer.');

    const failed = render(switchRow({ hint: 'Such as main or footer.', error: 'Enter a menu' }));

    expect(failed.querySelector('[role=alert]')?.textContent).toBe('Enter a menu');
    expect(failed.textContent).not.toContain('Such as main or footer.');
  });

  it('names its input by the label and marks it invalid and required, described by the error', () => {
    const container = render(
      <PanelFormRow label="Name" required error="Enter a name">
        <Input />
      </PanelFormRow>,
    );

    const input = container.querySelector('input');
    const label = document.getElementById(input?.getAttribute('aria-labelledby') ?? '');
    const message = document.getElementById(input?.getAttribute('aria-describedby') ?? '');

    expect(label?.textContent).toBe('Name *');
    expect(message?.textContent).toBe('Enter a name');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(input?.getAttribute('aria-required')).toBe('true');
  });

  it('says a required picker is required in its description, since a button cannot be marked required', () => {
    const container = render(
      <PanelFormRow label="Owner" required error="Pick an owner">
        <Popover>
          <Combobox.Trigger>
            <Combobox.Value placeholder="Pick an owner" />
          </Combobox.Trigger>
        </Popover>
      </PanelFormRow>,
    );

    const trigger = container.querySelector('button');

    const description = (trigger?.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);

    expect(trigger?.hasAttribute('aria-required')).toBe(false);
    expect(trigger?.getAttribute('aria-invalid')).toBe('true');
    expect(description).toEqual(['Required', 'Pick an owner']);
  });

  it('marks a required select required, as a combobox may be', () => {
    const container = render(
      <PanelFormRow label="Type" required>
        <Select value="">
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
        </Select>
      </PanelFormRow>,
    );

    const trigger = container.querySelector('[role=combobox]');

    expect(trigger?.getAttribute('aria-required')).toBe('true');
  });

  it('names a text editor by the label, with its placeholder', async () => {
    const container = render(
      <PanelFormRow label="Description" hint="Shown on the card.">
        <Editor onChange={() => undefined} placeholder="Add a description…" />
      </PanelFormRow>,
    );

    const box = await vi.waitFor(() => {
      const found = container.querySelector('[role=textbox]');

      if (!found) throw new Error('no editor yet');

      return found;
    });

    const label = document.getElementById(box.getAttribute('aria-labelledby') ?? '');
    const hint = document.getElementById(box.getAttribute('aria-describedby') ?? '');

    expect(label?.textContent).toBe('Description');
    expect(hint?.textContent).toBe('Shown on the card.');
    expect(box.hasAttribute('aria-label')).toBe(false);

    // BlockNote draws the placeholder from a style it adds to the page.
    const rules = [...document.styleSheets].flatMap((sheet) =>
      [...sheet.cssRules].map((rule) => rule.cssText),
    );

    expect(rules.join('\n')).toContain('Add a description…');
  });

  it('marks a text editor invalid, described by the error, once the row has one', async () => {
    const container = render(<Checked />);

    const box = await vi.waitFor(() => {
      const found = container.querySelector('[role=textbox]');

      if (!found) throw new Error('no editor yet');

      return found;
    });

    expect(box.getAttribute('aria-required')).toBe('true');
    expect(box.hasAttribute('aria-invalid')).toBe(false);

    act(() => container.querySelector('button')?.click());

    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Enter a description',
    );
  });

  it('cuts a long label at two lines in a side panel, and shows it whole on the record page', () => {
    expect(labelClamped(render(switchRow({})))).toBe(true);

    const page = render(
      <PanelExpansionContext.Provider value={{ expanded: true }}>
        {switchRow({})}
      </PanelExpansionContext.Provider>,
    );

    expect(labelClamped(page)).toBe(false);
  });
});

/** A form whose size, under "More details", is wrong each time it is saved. */
const SizeForm = ({ readOnly }: { readOnly?: boolean }) => {
  const [error, setError] = useState<string>();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setError('Enter a number');
      }}
    >
      <PanelFormLayout readOnly={readOnly} onCancel={() => undefined}>
        <PanelFormMore>
          <PanelFormRow label="Size" error={error}>
            <Input />
          </PanelFormRow>
        </PanelFormMore>
      </PanelFormLayout>
    </form>
  );
};

const more = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[role=button][aria-expanded]');

const isOpen = (container: HTMLElement) => more(container)?.getAttribute('aria-expanded');

const save = (container: HTMLElement) =>
  act(async () => container.querySelector('form')?.requestSubmit());

describe('PanelFormMore', () => {
  it('opens on an error inside it, and again when saved with the same error', async () => {
    const container = render(<SizeForm />);

    expect(isOpen(container)).toBe('false');

    await save(container);
    expect(isOpen(container)).toBe('true');

    act(() => more(container)?.click());
    expect(isOpen(container)).toBe('false');

    await save(container);
    expect(isOpen(container)).toBe('true');
  });

  it('opens for a member who may only look', () => {
    const container = render(<SizeForm readOnly />);

    expect(more(container)?.matches(':disabled')).toBe(false);

    act(() => more(container)?.click());
    expect(isOpen(container)).toBe('true');
  });
});

const layout = (onCancel: () => void, focusFirst?: boolean) => (
  <form>
    <PanelFormLayout onCancel={onCancel} focusFirst={focusFirst}>
      <PanelFormRow label="Picture">
        <button type="button">Upload</button>
      </PanelFormRow>
      <PanelFormRow label="Name">
        <Input />
      </PanelFormRow>
    </PanelFormLayout>
  </form>
);

describe('PanelFormLayout', () => {
  it('puts the cursor in the first field it can type into', () => {
    const container = render(layout(() => undefined));

    expect(document.activeElement).toBe(container.querySelector('input'));
  });

  it('leaves the cursor alone in a saved record’s form', () => {
    const container = render(layout(() => undefined, false));

    expect(document.activeElement).not.toBe(container.querySelector('input'));
  });

  it('shows its rows without the buttons, and disabled, to a member who may only look', () => {
    const container = render(
      <PanelFormLayout readOnly onCancel={() => undefined}>
        <PanelFormRow label="Name" htmlFor="name">
          <Input id="name" defaultValue="News" />
        </PanelFormRow>
      </PanelFormLayout>,
    );

    expect(container.querySelector('input')?.closest('fieldset')?.disabled).toBe(true);
    expect(container.querySelector('button')).toBeNull();
  });

  it('leaves on Escape while nothing was typed', () => {
    let cancelled = 0;
    const container = render(layout(() => (cancelled += 1)));
    const input = container.querySelector('input');

    act(() => {
      input?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
    });

    expect(cancelled).toBe(1);
  });
});
