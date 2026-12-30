// @vitest-environment happy-dom
import { act, type ComponentProps, type ReactNode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useHotkeys } from 'react-hotkeys-hook';
import { describe, expect, it, vi } from 'vite-plus/test';
import { Input } from '../../components/input';
import { setupDomRender } from '../../lib/render-in-dom';
import { PanelFormMore, PanelFormRow } from './PanelForm';
import { RecordActionForm, RecordFacts } from './RecordSummary';

const render = setupDomRender();

const payment = (
  props: Pick<ComponentProps<typeof RecordActionForm>, 'onSubmit' | 'onCancel' | 'saving' | 'ref'>,
) => (
  <RecordActionForm title="Take payment" submitLabel="Take ₮240,000" {...props}>
    <PanelFormRow label="Amount">
      <Input defaultValue="240000" />
    </PanelFormRow>
  </RecordActionForm>
);

const nothing = () => {};

/** Saves on submit, so the form renders again. */
const SavingPayment = ({ formRef }: { formRef: (form: HTMLFormElement | null) => void }) => {
  const [saving, setSaving] = useState(false);

  return payment({ ref: formRef, saving, onSubmit: () => setSaving(true), onCancel: nothing });
};

/** The record's panel around the form, with an Escape of its own. */
const PanelBehind = ({ onEscape, children }: { onEscape: () => void; children: ReactNode }) => {
  useHotkeys('esc', onEscape, { enableOnFormTags: true });

  return children;
};

const more = (error?: string) => (
  <PanelFormMore>
    <PanelFormRow label="Website" error={error}>
      <Input />
    </PanelFormRow>
  </PanelFormMore>
);

const submit = (container: HTMLElement) =>
  act(() => container.querySelector<HTMLButtonElement>('button[type=submit]')?.click());

describe('RecordActionForm', () => {
  it('is a form named by its title, with the cursor in its first field', () => {
    const container = render(payment({ onSubmit: nothing, onCancel: nothing }));
    const form = container.querySelector('form');
    const title = document.getElementById(form?.getAttribute('aria-labelledby') ?? '');

    expect(title?.textContent).toBe('Take payment');
    expect(document.activeElement).toBe(container.querySelector('input'));
  });

  it('opens and closes where scrollIntoView answers with a promise, as in Chrome', () => {
    const scroll = vi.fn<() => Promise<void>>(() => Promise.resolve());

    // Over Element's own, which is back once this one is deleted.
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scroll,
    });

    const onError = vi.spyOn(console, 'error');
    const container = render(payment({ onSubmit: nothing, onCancel: nothing }));

    expect(container.querySelector('form')).not.toBeNull();
    expect(scroll).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });

  it('sets the caller’s ref once, through a render of its own', () => {
    const ref = vi.fn<(form: HTMLFormElement | null) => void>();
    const container = render(<SavingPayment formRef={ref} />);

    submit(container);

    expect(container.querySelector('form')?.getAttribute('aria-busy')).toBe('true');
    expect(ref.mock.calls).toEqual([[container.querySelector('form')]]);
  });

  it('submits once, and not again while it saves', () => {
    const onSubmit = vi.fn<() => void>();
    const container = render(payment({ onSubmit, onCancel: nothing }));

    submit(container);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    const saving = render(payment({ onSubmit, onCancel: nothing, saving: true }));

    submit(saving);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('leaves on Escape without closing the record behind it', () => {
    const onCancel = vi.fn<() => void>();
    const onEscape = vi.fn<() => void>();

    const container = render(
      <PanelBehind onEscape={onEscape}>{payment({ onSubmit: nothing, onCancel })}</PanelBehind>,
    );

    act(() => {
      container
        .querySelector('input')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
        );
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onEscape).not.toHaveBeenCalled();
  });
});

describe('RecordFacts', () => {
  it('pairs each label with its value', () => {
    const container = render(
      <RecordFacts
        facts={[
          { label: 'Total', value: '₮480,000' },
          { label: 'Left to pay', value: '₮240,000', tone: 'warning' },
        ]}
      />,
    );

    const terms = [...container.querySelectorAll('dt')].map((term) => [
      term.textContent,
      term.nextElementSibling?.textContent,
    ]);

    expect(terms).toEqual([
      ['Total', '₮480,000'],
      ['Left to pay', '₮240,000'],
    ]);
  });
});

describe('PanelFormMore', () => {
  it('keeps the optional fields folded, and opens when one of them has an error', async () => {
    const container = document.createElement('div');

    document.body.append(container);

    const root = createRoot(container);

    act(() => root.render(more()));

    const trigger = container.querySelector('[role=button]');

    expect(trigger?.getAttribute('aria-expanded')).toBe('false');

    await act(async () => root.render(more('Enter a web address')));
    await vi.waitFor(() => expect(trigger?.getAttribute('aria-expanded')).toBe('true'));

    act(() => root.unmount());
  });
});
