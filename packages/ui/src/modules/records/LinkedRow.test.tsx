// @vitest-environment happy-dom
import { act, useState } from 'react';
import { expect, it } from 'vite-plus/test';
import { PanelFormRow } from '../record-panel/PanelForm';
import { settle, setupPageRender } from '../../lib/render-page';
import { LinkedRow } from './LinkedRow';

const page = setupPageRender();

const OwnerRow = ({ link }: { link: string | null }) => {
  const [open, setOpen] = useState(false);

  return (
    <LinkedRow
      link={link}
      addLabel="Add owner"
      changeLabel="Change owner"
      emptyLabel="Nobody"
      picker={<p>Bold</p>}
      open={open}
      onOpenChange={setOpen}
    />
  );
};

it.each([
  { link: null, name: 'Add owner' },
  { link: 'Saraa', name: 'Change owner' },
])('names its picker "$name" for screen readers', async ({ link, name }) => {
  const container = page(<OwnerRow link={link} />);

  act(() => container.querySelector('button')?.click());
  await settle();

  expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(name);
});

it('says its form row’s label first, and the row’s error', async () => {
  const container = page(
    <PanelFormRow label="Referred by" error="Pick another">
      <OwnerRow link={null} />
    </PanelFormRow>,
  );

  await settle();

  const button = container.querySelector('button');

  const textOf = (attribute: string) =>
    (button?.getAttribute(attribute) ?? '')
      .split(' ')
      .map((id) => document.getElementById(id))
      .map((element) => element?.getAttribute('aria-label') ?? element?.textContent)
      .join(' ');

  expect(textOf('aria-labelledby')).toBe('Referred by Add owner');
  expect(textOf('aria-describedby')).toBe('Pick another');
});
