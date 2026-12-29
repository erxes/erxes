// @vitest-environment happy-dom
import { createInstance } from 'i18next';
import { act, useState } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it, vi } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../../lib/render-in-dom';
import {
  keyGalleryImages,
  moveGalleryImage,
  type GalleryImage,
  type GalleryImageText,
  type GalleryLayout,
} from '../utils/galleryImages';
import { GalleryView } from './GalleryLayouts';

// Outside an editor there is no file resolver: each image shows its own address.
vi.mock('@blocknote/react', () => ({
  useResolveUrl: (url: string) => ({ loadingState: 'loaded', downloadUrl: url }),
}));

const renderInDom = setupDomRender();

const i18n = createInstance();

void i18n.use(initReactI18next).init({ lng: 'en', resources: {}, initAsync: false });

const photo = (name: string): GalleryImage => ({ url: `/files/${name}`, caption: name });

/** A gallery in an editor: its images change as the editor saves them. */
const Gallery = ({ layout, initial }: { layout: GalleryLayout; initial: GalleryImage[] }) => {
  const [images, setImages] = useState(initial);

  return (
    <>
      <GalleryView
        layout={layout}
        columns={3}
        images={keyGalleryImages(images)}
        actions={{
          count: images.length,
          readonly: false,
          texts: images.map(({ caption = '', alt = '' }) => ({ caption, alt })),
          onZoom: () => undefined,
          onMove: (index, by) => setImages(moveGalleryImage(images, index, by)),
          onText: (index, text: GalleryImageText) =>
            setImages(images.map((image, at) => (at === index ? { ...image, ...text } : image))),
          onRemove: (index) => setImages(images.filter((_, at) => at !== index)),
        }}
      />
      <button type="button" onClick={() => setImages([...images, photo('added')])}>
        Add image
      </button>
    </>
  );
};

const render = (layout: GalleryLayout, names: string[]) =>
  renderInDom(
    <I18nextProvider i18n={i18n}>
      <Gallery layout={layout} initial={names.map(photo)} />
    </I18nextProvider>,
  );

const byLabel = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

const click = (element: HTMLElement | null) => act(() => element?.click());

/** The image the carousel shows, by its caption. */
const shown = (container: HTMLElement) =>
  container.querySelector('button[aria-label="Image options"] img')?.getAttribute('alt');

const thumbnails = (container: HTMLElement) =>
  [...container.querySelectorAll('button[aria-label^="Show image"] img')].map((img) =>
    img.getAttribute('alt'),
  );

/** Opens the shown image's options and picks one. */
const choose = async (option: string) => {
  click(byLabel('Image options'));
  await actUntil(() => document.querySelector('[role="menuitem"]') !== null);

  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((element) =>
    element.textContent?.includes(option),
  );

  click(item ?? null);
};

describe('a carousel gallery in the editor', () => {
  it('steps through images with its arrows, without opening the image options', () => {
    const container = render('carousel', ['a', 'b', 'c']);

    click(byLabel('Next image'));

    expect(shown(container)).toBe('b');
    expect(container.textContent).toContain('2 / 3');
    expect(document.querySelector('[role="menuitem"]')).toBeNull();
  });

  it('moves the shown image forward and keeps showing it', async () => {
    const container = render('thumbnails', ['a', 'b', 'c']);

    await choose('Move forward');

    expect(thumbnails(container)).toEqual(['b', 'a', 'c']);
    expect(shown(container)).toBe('a');
  });

  it('shows the image before a removed last one, and stays there as images are added', async () => {
    const container = render('thumbnails', ['a', 'b', 'c']);

    click(byLabel('Show image 3'));
    await choose('Remove image');

    expect(shown(container)).toBe('b');

    click(
      [...container.querySelectorAll('button')].find((b) => b.textContent === 'Add image') ?? null,
    );

    expect(thumbnails(container)).toEqual(['a', 'b', 'added']);
    expect(shown(container)).toBe('b');
  });
});

/** The open dialog's field under `label`. */
const fieldOf = (label: string) =>
  [...document.querySelectorAll('label')].find((element) => element.textContent === label)?.control;

/**
 * Types into a field. React tracks the value it last set and skips an input event that matches
 * it: setting the value through the prototype's setter goes past that tracker, as typing does.
 */
const type = (field: HTMLElement | null | undefined, text: string) =>
  act(() => {
    if (!field) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('the words of a gallery picture', () => {
  it('are set from the picture options: the caption shows under it, the alt text is read out', async () => {
    const container = render('grid', ['a']);

    await choose('Caption and alt text');
    await actUntil(() => Boolean(fieldOf('Caption')));

    type(fieldOf('Caption'), 'Lake Khövsgöl');
    type(fieldOf('Alt text'), 'A blue lake between hills');
    act(() => document.querySelector('form')?.requestSubmit());

    await actUntil(() => container.querySelector('figcaption')?.textContent === 'Lake Khövsgöl');

    expect(container.querySelector('figcaption')?.textContent).toBe('Lake Khövsgöl');
    expect(shown(container)).toBe('A blue lake between hills');
    expect(document.querySelector('form')).toBeNull();
  });
});
