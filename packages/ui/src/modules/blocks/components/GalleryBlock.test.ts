// @vitest-environment happy-dom
import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vite-plus/test';
import { BLOCK_SCHEMA } from '../constant/blockEditorSchema';

const editor = () => BlockNoteEditor.create({ schema: BLOCK_SCHEMA });

/** The gallery in saved HTML, as a website reads it. */
const galleryIn = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').querySelector('.erxes-editor-gallery');

/** A gallery as a website gets it: the editor's saved HTML of one gallery block. */
const saved = (layout: string, watermark: 'on' | 'off' = 'on') =>
  galleryIn(
    editor().blocksToHTMLLossy([
      {
        type: 'gallery',
        props: {
          images: JSON.stringify([
            { url: 'https://example.com/a.png', caption: 'a' },
            { url: 'https://example.com/b.png', caption: 'b' },
            { url: 'https://example.com/c.png', alt: 'A blue lake' },
          ]),
          layout,
          watermark,
        },
      },
    ]),
  );

/** The data-watermark of each image in a saved gallery. */
const watermarksOf = (gallery: Element | null) =>
  [...(gallery?.querySelectorAll('img') ?? [])].map((img) => img.getAttribute('data-watermark'));

/** Saved HTML opened in the editor and saved again. */
const reopened = (html: string) => {
  const opened = editor();

  return galleryIn(opened.blocksToHTMLLossy(opened.tryParseHTMLToBlocks(html)));
};

/** How the saved gallery lays its images out. */
const displayOf = (layout: string) => {
  const gallery = saved(layout);

  return gallery instanceof HTMLElement ? gallery.style.display : undefined;
};

const altsOf = (gallery: Element | null) =>
  [...(gallery?.querySelectorAll('img') ?? [])].map((img) => img.getAttribute('alt'));

const captionsOf = (gallery: Element | null) =>
  [...(gallery?.querySelectorAll('figcaption') ?? [])].map((caption) => caption.textContent);

describe("a gallery's saved HTML", () => {
  it('names its layout', () => {
    expect(saved('thumbnails')?.getAttribute('data-layout')).toBe('thumbnails');
  });

  it('lays out a carousel as a strip, and an unknown layout as a grid', () => {
    expect(displayOf('carousel')).toBe('flex');
    expect(displayOf('mosaic')).toBe('grid');
  });

  it('keeps the images in order with their captions', () => {
    expect(captionsOf(saved('carousel'))).toEqual(['a', 'b']);
  });

  it('opens again in the editor with its layout and images', () => {
    const gallery = reopened(saved('carousel')?.outerHTML ?? '');

    expect(gallery?.getAttribute('data-layout')).toBe('carousel');
    expect(captionsOf(gallery)).toEqual(['a', 'b']);
  });
});

describe("a gallery's watermark in saved HTML", () => {
  it('reads out the alt text, or the caption without one, and opens again with them', () => {
    const gallery = saved('grid');

    expect(altsOf(gallery)).toEqual(['a', 'b', 'A blue lake']);
    expect(altsOf(reopened(gallery?.outerHTML ?? ''))).toEqual(['a', 'b', 'A blue lake']);
  });

  it('marks every image when the gallery turns the watermark off', () => {
    expect(watermarksOf(saved('grid', 'off'))).toEqual(['off', 'off', 'off']);
    expect(watermarksOf(saved('carousel', 'off'))).toEqual(['off', 'off', 'off']);
  });

  it('marks no image when the watermark is on', () => {
    expect(watermarksOf(saved('grid'))).toEqual([null, null, null]);
  });

  it('opens again in the editor with its watermark off', () => {
    expect(watermarksOf(reopened(saved('grid', 'off')?.outerHTML ?? ''))).toEqual([
      'off',
      'off',
      'off',
    ]);
  });
});
