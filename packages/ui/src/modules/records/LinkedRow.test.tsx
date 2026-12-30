// @vitest-environment happy-dom
import { act, useState } from 'react';
import { expect, it } from 'vite-plus/test';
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
