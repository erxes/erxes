// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { setupDomRender } from '../../../lib/render-in-dom';
import { PanelField } from '../../record-panel/PanelField';
import { TextField } from './TextField';

const render = setupDomRender();

const open = async (multiline: boolean, onSave: (value: string) => void) => {
  const container = render(
    <PanelField label="Description">
      <TextField multiline={multiline} variant="field" value="First line" onSave={onSave} />
    </PanelField>,
  );

  await act(async () => container.querySelector('button')?.click());

  const box = document.querySelector<HTMLElement>('form input, form textarea');

  if (!box) throw new Error('no editor');

  return box;
};

const enter = (box: HTMLElement, options: KeyboardEventInit = {}) =>
  act(async () => {
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...options }));
  });

const type = (box: HTMLElement, text: string) =>
  act(async () => {
    const prototype = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;

    // React sees a change only through the element's own setter.
    Object.getOwnPropertyDescriptor(prototype.prototype, 'value')?.set?.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('TextField', () => {
  it('names its editor by the row’s label and saves on Enter', async () => {
    const onSave = vi.fn<(value: string) => void>();
    const box = await open(false, onSave);

    expect(document.getElementById(box.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Description',
    );

    await type(box, 'Second');
    await enter(box);

    expect(onSave).toHaveBeenCalledExactlyOnceWith('Second');
  });

  it('over several lines, Enter starts a line and Ctrl Enter saves', async () => {
    const onSave = vi.fn<(value: string) => void>();
    const box = await open(true, onSave);

    expect(box.tagName).toBe('TEXTAREA');

    await type(box, 'First line\nSecond');
    await enter(box);
    expect(onSave).not.toHaveBeenCalled();

    await enter(box, { ctrlKey: true });
    expect(onSave).toHaveBeenCalledExactlyOnceWith('First line\nSecond');
  });
});
