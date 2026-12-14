// @vitest-environment happy-dom
import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vite-plus/test';
import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';

const editor = () => BlockNoteEditor.create({ schema: BLOCK_SCHEMA });

/** The image's figure in saved HTML, as a website reads it. */
const figureIn = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').querySelector('figure.erxes-editor-image');

/** An image as a website gets it: the editor's saved HTML of one image block. */
const saved = (props: { textAlignment?: 'left' | 'center' | 'right' }) =>
  figureIn(
    editor().blocksToHTMLLossy([
      { type: 'image', props: { url: 'https://example.com/a.png', previewWidth: 300, ...props } },
    ]),
  );

/** Saved HTML opened in the editor and saved again. */
const reopened = (html: string) => {
  const opened = editor();

  return figureIn(opened.blocksToHTMLLossy(opened.tryParseHTMLToBlocks(html)));
};

const marginOf = (figure: Element | null) =>
  figure instanceof HTMLElement ? figure.style.margin : undefined;

describe("an image's saved HTML", () => {
  it('keeps the image on the left by default, as the editor shows it', () => {
    const figure = saved({});

    expect(figure?.getAttribute('data-text-alignment')).toBe('left');
    expect(marginOf(figure)).toBe('0px auto 0px 0px');
  });

  it('names a centred or right-aligned image and places it there', () => {
    expect(saved({ textAlignment: 'center' })?.getAttribute('data-text-alignment')).toBe('center');
    expect(marginOf(saved({ textAlignment: 'center' }))).toBe('0px auto');
    expect(marginOf(saved({ textAlignment: 'right' }))).toBe('0px 0px 0px auto');
  });

  it('opens again in the editor with its alignment', () => {
    const figure = saved({ textAlignment: 'right' });

    expect(reopened(figure?.outerHTML ?? '')?.getAttribute('data-text-alignment')).toBe('right');
  });
});
