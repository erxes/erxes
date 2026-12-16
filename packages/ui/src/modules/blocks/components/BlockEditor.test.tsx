// @vitest-environment happy-dom
import { useCreateBlockNote } from '@blocknote/react';
import { createInstance } from 'i18next';
import { act } from 'react';
import { createPortal } from 'react-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it, vi } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../../lib/render-in-dom';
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

const i18n = createInstance();

void i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

/** An editor with one gallery, as a page shows it; `onSave` gets its HTML after each change. */
const GalleryEditor = ({
  watermark,
  onSave,
}: {
  watermark?: boolean;
  onSave: (html: string) => void;
}) => {
  const editor = useCreateBlockNote({
    schema: BLOCK_SCHEMA,
    initialContent: [
      {
        type: 'gallery',
        props: { images: JSON.stringify([{ url: 'https://example.com/a.png' }]) },
      },
    ],
  });

  return (
    <I18nextProvider i18n={i18n}>
      <BlockEditor
        editor={editor}
        watermark={watermark}
        formattingToolbar={false}
        sideMenu={false}
        onChange={() => onSave(editor.blocksToHTMLLossy(editor.document))}
      />
    </I18nextProvider>
  );
};

/** The switch named Watermark, as a screen reader finds it. */
const watermarkSwitch = () =>
  [...document.querySelectorAll<HTMLElement>('[role="switch"]')].find((element) =>
    (element.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .some((id) => document.getElementById(id)?.textContent === 'Watermark'),
  );

describe('the watermark of a gallery in the editor', () => {
  it('is a switch, on by default, where the page watermarks images', async () => {
    const onSave = vi.fn<(html: string) => void>();
    renderInDom(<GalleryEditor watermark onSave={onSave} />);
    await actUntil(() => watermarkSwitch() !== undefined);

    expect(watermarkSwitch()?.getAttribute('aria-checked')).toBe('true');

    act(() => watermarkSwitch()?.click());
    await actUntil(() => watermarkSwitch()?.getAttribute('aria-checked') === 'false');

    expect(watermarkSwitch()?.getAttribute('aria-checked')).toBe('false');
    expect(onSave).toHaveBeenLastCalledWith(expect.stringContaining('data-watermark="off"'));
  });

  it('is not offered where the page does not watermark images', async () => {
    renderInDom(<GalleryEditor onSave={() => undefined} />);
    await actUntil(() => document.querySelector('.erxes-editor-gallery, img') !== null);

    expect(document.querySelector('img')).not.toBeNull();
    expect(watermarkSwitch()).toBeUndefined();
  });
});
