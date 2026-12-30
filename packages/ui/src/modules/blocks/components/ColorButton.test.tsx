// @vitest-environment happy-dom
import { useCreateBlockNote } from '@blocknote/react';
import { createInstance } from 'i18next';
import { act, useEffect } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../../lib/render-in-dom';
import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';
import { BlockEditor } from './BlockEditor';
import { Editor } from './Editor';

const renderInDom = setupDomRender();

const i18n = createInstance();

void i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

/** Pastes HTML into an empty editor, as a browser does, and gives the paragraphs it shows. */
const paste = async (html: string) => {
  renderInDom(
    <I18nextProvider i18n={i18n}>
      <Editor onChange={() => {}} />
    </I18nextProvider>,
  );
  await actUntil(() => document.querySelector('.bn-editor') !== null);

  const clipboardData = new DataTransfer();

  clipboardData.setData('text/html', html);
  act(() => {
    document
      .querySelector('.bn-editor')
      ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  });

  return [...document.querySelectorAll('.bn-editor [data-content-type="paragraph"]')].filter(
    (paragraph) => paragraph.textContent,
  );
};

describe('pasted text', () => {
  it.each([
    ['white', '#fff', 'white'],
    ['black', 'rgb(0, 0, 0)', 'windowtext'],
    ['gray', '#374151', 'rgb(250, 250, 250)'],
    ['a newer notation', 'oklch(0.98 0.003 250)', 'transparent'],
  ])('takes the color of the page it is in, not %s', async (_, color, background) => {
    const style = `color: ${color}; background-color: ${background}`;

    const paragraphs = await paste(
      `<p style="${style}">On the block</p><p><b style="${style}">On the letters</b></p>`,
    );

    expect(paragraphs.map((paragraph) => paragraph.textContent)).toEqual([
      'On the block',
      'On the letters',
    ]);
    expect(paragraphs[1]?.querySelector('strong')).not.toBeNull();

    for (const { outerHTML } of paragraphs) {
      expect(outerHTML).not.toMatch(/data-(text|background)-color|data-style-type="\w+Color"/u);
    }
  });

  it('keeps a color its writer chose', async () => {
    const [paragraph] = await paste('<p>Now <span style="color: #c00000">in red</span></p>');
    const colored = paragraph?.querySelector('[data-style-type="textColor"]');

    expect(colored?.textContent).toBe('in red');
    expect(colored?.getAttribute('data-value')).toBe('#c00000');
  });
});

type TextEditor = typeof BLOCK_SCHEMA.BlockNoteEditor;

const Page = ({ onEditor }: { onEditor: (editor: TextEditor) => void }) => {
  const editor = useCreateBlockNote({ schema: BLOCK_SCHEMA });

  useEffect(() => onEditor(editor), [editor, onEditor]);

  return <BlockEditor editor={editor} sideMenu={false} />;
};

/** An empty editor on the page. */
const openEditor = () => {
  const made: TextEditor[] = [];

  renderInDom(
    <I18nextProvider i18n={i18n}>
      <Page
        onEditor={(editor) => {
          made.push(editor);
        }}
      />
    </I18nextProvider>,
  );

  const [editor] = made;

  if (!editor) throw new Error('No editor');

  return editor;
};

const WHITE = { textColor: '#ffffff', backgroundColor: '#ffffff' };

/** An article saved before pasting cleaned colors: white blocks, white letters and a white table cell. */
const openWhiteArticle = () => {
  const editor = openEditor();

  act(() => {
    editor.replaceBlocks(editor.document, [
      { type: 'paragraph', props: WHITE, content: 'First' },
      {
        type: 'paragraph',
        props: WHITE,
        content: [{ type: 'text', text: 'Second', styles: { bold: true, ...WHITE } }],
        children: [{ type: 'paragraph', props: WHITE, content: 'Nested' }],
      },
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [{ cells: [{ type: 'tableCell', props: WHITE, content: 'Cell' }] }],
        },
      },
      { type: 'paragraph', content: 'Last' },
    ]);
  });

  return editor;
};

const select = (editor: TextEditor, from: string, to: string) => {
  const idOf = (words: string) => {
    let id = '';

    editor.forEachBlock((block) => {
      if (JSON.stringify(block.content ?? '').includes(words)) id = block.id;

      return true;
    });

    return id;
  };

  act(() => {
    editor.focus();
    editor.setSelection(idOf(from), idOf(to));
  });
};

const colorsButton = () => document.querySelector<HTMLElement>('[data-test="colors"]');

const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')];

/** Opens the toolbar's Colors menu: the text colors, then the background colors. */
const openColors = async () => {
  await actUntil(() => colorsButton() !== null);
  await act(async () => colorsButton()?.click());
  await actUntil(() => menuItems().length > 0);

  return menuItems();
};

describe("the toolbar's colors", () => {
  it('clears every selected block, nested one and table cell with one Auto', async () => {
    const editor = openWhiteArticle();

    select(editor, 'First', 'Last');

    const [autoText] = await openColors();

    act(() => autoText?.click());
    expect(JSON.stringify(editor.document)).not.toContain('"textColor":"#ffffff"');
    // The background is a color of its own, and bold is no color.
    expect(editor.document.slice(0, 2)).toMatchObject([
      { props: { textColor: 'default', backgroundColor: '#ffffff' } },
      { content: [{ text: 'Second', styles: { bold: true, backgroundColor: '#ffffff' } }] },
    ]);

    act(() => {
      editor.undo();
    });
    expect(editor.document.slice(0, 2)).toMatchObject([
      { props: WHITE },
      { props: WHITE, content: [{ styles: WHITE }] },
    ]);
  });

  it('leaves the blocks outside the selection alone', async () => {
    const editor = openWhiteArticle();

    select(editor, 'Second', 'Nested');

    const [autoText] = await openColors();

    act(() => autoText?.click());
    expect(editor.document.slice(0, 2)).toMatchObject([
      { props: { textColor: '#ffffff' } },
      { props: { textColor: 'default' } },
    ]);
  });

  it('checks Auto only when the text has no color, on its letters or its block', async () => {
    const editor = openWhiteArticle();

    select(editor, 'First', 'Second');

    const [autoText] = await openColors();

    expect(autoText?.getAttribute('aria-checked')).toBe('false');
    act(() => autoText?.click());

    const [cleared] = await openColors();

    expect(cleared?.getAttribute('aria-checked')).toBe('true');
  });
});
