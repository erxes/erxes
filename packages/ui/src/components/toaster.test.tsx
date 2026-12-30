// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vite-plus/test';
import { toast } from '../hooks/use-toast';
import { settle, setupPageRender } from '../lib/render-page';
import { PanelFormRow } from '../modules/record-panel/PanelForm';
import { RecordActionForm } from '../modules/record-panel/RecordSummary';
import { Input } from './input';
import { Toaster } from './toaster';

const page = setupPageRender();

it('leaves the keyboard to the page: Escape still closes a form while a toast is shown', async () => {
  const onCancel = vi.fn<() => void>();

  const container = page(
    <>
      <Toaster />
      <RecordActionForm title="Take payment" onSubmit={() => {}} onCancel={onCancel}>
        <PanelFormRow label="Amount">
          <Input />
        </PanelFormRow>
      </RecordActionForm>
    </>,
  );

  act(() => void toast({ title: 'Saved' }));
  await settle();
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Saved');

  act(() => {
    container
      .querySelector('input')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
      );
  });

  expect(onCancel).toHaveBeenCalledTimes(1);
});
