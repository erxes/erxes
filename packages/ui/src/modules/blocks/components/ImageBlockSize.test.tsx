// @vitest-environment happy-dom
import { createInstance } from 'i18next';
import { act, useEffect } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../../lib/render-in-dom';
import { useCreateBlockNote } from '@blocknote/react';
import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';
import { BlockEditor } from './BlockEditor';
import { Editor } from './Editor';

const renderInDom = setupDomRender();

const i18n = createInstance();

void i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

/** An editor with one image of the default size; `onEditor` gets the editor. */
const ImageEditor = ({ onEditor }: { onEditor: (editor: unknown) => void }) => {
  const editor = useCreateBlockNote({
    schema: BLOCK_SCHEMA,
    initialContent: [{ type: 'image', props: { url: 'https://example.com/icon.png' } }],
  });

  useEffect(() => onEditor(editor), [editor, onEditor]);

  return <BlockEditor editor={editor} formattingToolbar={false} sideMenu={false} />;
};

/** The editor's image loaded with a picture `width` pixels wide; happy-dom loads none itself. */
const loadedAt = async (width: number) => {
  let editor: unknown;

  renderInDom(
    <I18nextProvider i18n={i18n}>
      <ImageEditor
        onEditor={(made) => {
          editor = made;
        }}
      />
    </I18nextProvider>,
  );
  await actUntil(() => document.querySelector('img.bn-visual-media') !== null);

  const img = document.querySelector<HTMLImageElement>('img.bn-visual-media');

  if (img) {
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: width });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: width });
    act(() => {
      img.dispatchEvent(new Event('load'));
    });
  }

  return editor;
};

describe("an image's default size", () => {
  it('keeps a picture narrower than it at its own width', async () => {
    const editor = await loadedAt(64);

    expect(editor).toHaveProperty(['document', 0, 'props', 'size'], 'custom');
    expect(editor).toHaveProperty(['document', 0, 'props', 'previewWidth'], 64);
  });

  it('leaves a picture as wide as it, or wider, at the default', async () => {
    expect(await loadedAt(1600)).toHaveProperty(['document', 0, 'props', 'size'], 'default');
  });
});

describe('an image saved as blocks with an older style, in the editor', () => {
  it('floats where it was floated, at the width it was fitted to', async () => {
    const content = JSON.stringify([
      {
        id: 'old-image',
        type: 'image',
        props: { url: 'https://example.com/a.png', imageStyle: 'float-left', previewWidth: 280 },
        children: [],
      },
    ]);

    renderInDom(
      <I18nextProvider i18n={i18n}>
        <Editor initialContent={content} onChange={() => undefined} />
      </I18nextProvider>,
    );
    await actUntil(() => document.getElementById('erxes-img-float-old-image') !== null);

    const float = document.getElementById('erxes-img-float-old-image')?.textContent ?? '';

    expect(float).toMatch(/float:left/);
    expect(float).toMatch(/max-width:280px/);
  });
});
