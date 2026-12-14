// @vitest-environment happy-dom
import { useCreateBlockNote } from '@blocknote/react';
import { act } from 'react';
import { createPortal } from 'react-dom';
import { describe, expect, it, vi } from 'vite-plus/test';
import { setupDomRender } from '../../../lib/render-in-dom';
import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';
import { BlockEditor } from './BlockEditor';

const renderInDom = setupDomRender();

/** BlockNote's caption popover: a form of its own, drawn in a portal outside the page's form. */
const CaptionPopover = () =>
  createPortal(
    <form aria-label="Caption" onSubmit={(event) => event.preventDefault()}>
      <input name="caption" />
    </form>,
    document.body,
  );

/** An editor in a page's form; the popover is inside the editor for React's events. */
const PageWithEditor = ({ onPageSubmit }: { onPageSubmit: () => void }) => {
  const editor = useCreateBlockNote({ schema: BLOCK_SCHEMA });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onPageSubmit();
      }}
    >
      <BlockEditor editor={editor} formattingToolbar={false} sideMenu={false}>
        <CaptionPopover />
      </BlockEditor>
    </form>
  );
};

describe('a block editor in a form', () => {
  it('keeps a form inside the editor from submitting the page', () => {
    const onPageSubmit = vi.fn<() => void>();
    renderInDom(<PageWithEditor onPageSubmit={onPageSubmit} />);

    act(() =>
      document.querySelector<HTMLFormElement>('form[aria-label="Caption"]')?.requestSubmit(),
    );

    expect(document.querySelector('form[aria-label="Caption"]')).not.toBeNull();
    expect(onPageSubmit).not.toHaveBeenCalled();
  });
});
