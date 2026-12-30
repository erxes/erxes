// @vitest-environment happy-dom
import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vite-plus/test';
import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';
import type { ImageRenderProps } from '../constant/imageBlockConfig';
import { parseBlocks } from '../utils/parseBlocks';

const editor = () => BlockNoteEditor.create({ schema: BLOCK_SCHEMA });

/** The image's figure in saved HTML, as a website reads it. */
const figureIn = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').querySelector('figure.erxes-editor-image');

/** The editor's saved HTML of one image block. */
const savedHtml = (props: Partial<ImageRenderProps['block']['props']>) =>
  editor().blocksToHTMLLossy([
    { type: 'image', props: { url: 'https://example.com/a.png', previewWidth: 300, ...props } },
  ]);

/** An image as a website gets it. */
const saved = (props: Partial<ImageRenderProps['block']['props']>) => figureIn(savedHtml(props));

/** Saved HTML opened in the editor and saved again. */
const reopened = (html: string) => {
  const opened = editor();

  return figureIn(opened.blocksToHTMLLossy(opened.tryParseHTMLToBlocks(html)));
};

const styleOf = (element: Element | null | undefined) =>
  element instanceof HTMLElement ? element.style : undefined;

const altOf = (figure: Element | null) => figure?.querySelector('img')?.getAttribute('alt');

/** A captioned image from another page, with this alt text. */
const captioned = (alt: string) =>
  `<figure><img src="https://example.com/a.png" alt="${alt}"><figcaption>Lake</figcaption></figure>`;

/** The placement, size and ratio a figure names. */
const layoutOf = (figure: Element | null) => ({
  placement: figure?.getAttribute('data-placement'),
  size: figure?.getAttribute('data-size'),
  ratio: figure?.getAttribute('data-ratio'),
});

describe("an image's saved HTML", () => {
  it('keeps the image on the left by default, as the editor shows it', () => {
    const figure = saved({});

    expect(figure?.getAttribute('data-text-alignment')).toBe('left');
    expect(styleOf(figure)?.margin).toBe('0px auto 0px 0px');
  });

  it('names a centred or right-aligned image and places it there', () => {
    expect(saved({ textAlignment: 'center' })?.getAttribute('data-text-alignment')).toBe('center');
    expect(styleOf(saved({ textAlignment: 'center' }))?.margin).toBe('0px auto');
    expect(styleOf(saved({ textAlignment: 'right' }))?.margin).toBe('0px 0px 0px auto');
  });

  it('opens again in the editor with its alignment', () => {
    const figure = saved({ textAlignment: 'right' });

    expect(reopened(figure?.outerHTML ?? '')?.getAttribute('data-text-alignment')).toBe('right');
  });

  it('is in the text, its default width and its own shape by default', () => {
    const figure = saved({});

    expect(layoutOf(figure)).toEqual({ placement: 'inline', size: 'default', ratio: 'original' });
    expect(styleOf(figure)?.maxWidth).toBe('480px');
    expect(figure?.getAttribute('style')).not.toMatch(/float/);
    expect(styleOf(figure?.querySelector('img'))?.aspectRatio).toBe('');
  });

  it('floats an image placed right at the width typed for it, cropped to its ratio', () => {
    const figure = saved({ placement: 'right', size: 'custom', previewWidth: 400, ratio: '16:9' });
    const img = figure?.querySelector('img');

    expect(layoutOf(figure)).toEqual({ placement: 'right', size: 'custom', ratio: '16:9' });
    // happy-dom writes React's cssFloat as `css-float`, which it then can't read back as float.
    expect(figure?.getAttribute('style')).toMatch(/float: right/);
    expect(styleOf(figure)?.maxWidth).toBe('400px');
    expect(img?.getAttribute('width')).toBe('400');
    expect(styleOf(img)?.aspectRatio).toBe('16 / 9');
    expect(styleOf(img)?.objectFit).toBe('cover');
  });

  it('spans the text at full width', () => {
    expect(styleOf(saved({ size: 'full' }))?.maxWidth).toBe('100%');
  });

  it('opens again in the editor with its placement, size and ratio', () => {
    const figure = saved({ placement: 'left', size: 'custom', previewWidth: 250, ratio: '3:4' });
    const again = reopened(figure?.outerHTML ?? '');

    expect(layoutOf(again)).toEqual({ placement: 'left', size: 'custom', ratio: '3:4' });
    expect(again?.querySelector('img')?.getAttribute('width')).toBe('250');
  });
});

describe("an image's watermark in saved HTML", () => {
  it('says what the image shows, and opens again with it', () => {
    const figure = saved({ caption: 'Lake Khövsgöl', alt: 'A blue lake' });

    expect(altOf(figure)).toBe('A blue lake');
    expect(altOf(saved({ caption: 'Lake Khövsgöl' }))).toBe('Lake Khövsgöl');
    expect(altOf(reopened(figure?.outerHTML ?? ''))).toBe('A blue lake');
  });

  it('keeps the alt text of an image it opens, but takes no file name for one', () => {
    expect(altOf(reopened(captioned('A blue lake')))).toBe('A blue lake');
    expect(altOf(reopened(captioned('IMG_2041.jpeg')))).toBe('Lake');
  });

  it('marks an image a website must not watermark', () => {
    const img = saved({ watermark: 'off' })?.querySelector('img');

    expect(img?.getAttribute('data-watermark')).toBe('off');
  });

  it('writes nothing for an image that gets the watermark', () => {
    expect(savedHtml({ watermark: 'on' })).not.toContain('data-watermark');
  });

  it('opens again in the editor with its watermark off', () => {
    const figure = reopened(saved({ watermark: 'off' })?.outerHTML ?? '');

    expect(figure?.querySelector('img')?.getAttribute('data-watermark')).toBe('off');
  });
});

/** An image saved before placement and size were apart, with one style for both, reopened. */
const legacy = (style: string) =>
  reopened(
    `<figure class="erxes-editor-image erxes-editor-image--${style}" data-image-style="${style}"><img src="https://example.com/a.png" width="300"></figure>`,
  );

describe('an image saved with an older style', () => {
  it('reads normal as in the text, at the width it was saved at', () => {
    const figure = legacy('normal');

    expect(layoutOf(figure)).toEqual({ placement: 'inline', size: 'custom', ratio: 'original' });
    expect(styleOf(figure)?.maxWidth).toBe('300px');
  });

  it('reads wide as in the text, at the width it was saved at', () => {
    expect(layoutOf(legacy('wide'))).toMatchObject({ placement: 'inline', size: 'custom' });
  });

  it('reads wide with no width as full width', () => {
    const figure = reopened(
      '<figure class="erxes-editor-image erxes-editor-image--wide" data-image-style="wide"><img src="https://example.com/a.png"></figure>',
    );

    expect(layoutOf(figure)).toMatchObject({ placement: 'inline', size: 'full' });
  });

  it('reads a float as that placement, at the width it was saved at', () => {
    expect(layoutOf(legacy('float-left'))).toMatchObject({ placement: 'left', size: 'custom' });
    expect(layoutOf(legacy('float-right'))).toMatchObject({ placement: 'right', size: 'custom' });
    expect(styleOf(legacy('float-left'))?.maxWidth).toBe('300px');
  });

  it('reads the style from the class alone', () => {
    const figure = reopened(
      '<img class="erxes-editor-image erxes-editor-image--float-right" src="https://example.com/a.png">',
    );

    expect(layoutOf(figure)).toMatchObject({ placement: 'right', size: 'default' });
  });
});

/** Old block JSON with one image, as the editor gets it to open. */
const openedJson = (props: Record<string, unknown>): unknown =>
  parseBlocks(
    JSON.stringify([
      {
        id: 'b1',
        type: 'image',
        props: { url: 'https://example.com/a.png', ...props },
        children: [],
      },
    ]),
  );

describe('an image saved as blocks with an older style', () => {
  it('keeps its float and the width it was fitted to', () => {
    const blocks = openedJson({ imageStyle: 'float-left', previewWidth: 280 });

    expect(blocks).toHaveProperty([0, 'props', 'placement'], 'left');
    expect(blocks).toHaveProperty([0, 'props', 'size'], 'custom');
    expect(blocks).toHaveProperty([0, 'props', 'previewWidth'], 280);
    expect(blocks).not.toHaveProperty([0, 'props', 'imageStyle']);
  });

  it('reads wide with no width as full width', () => {
    const blocks = openedJson({ imageStyle: 'wide', previewWidth: 0 });

    expect(blocks).toHaveProperty([0, 'props', 'placement'], 'inline');
    expect(blocks).toHaveProperty([0, 'props', 'size'], 'full');
  });

  it('leaves an image saved with a placement as it is', () => {
    const blocks = openedJson({ placement: 'right', size: 'default', previewWidth: 280 });

    expect(blocks).toHaveProperty([0, 'props', 'size'], 'default');
  });
});
