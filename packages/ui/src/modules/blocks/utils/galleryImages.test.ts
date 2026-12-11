import { describe, expect, it } from 'vite-plus/test';
import { moveGalleryImage, parseGalleryLayout } from './galleryImages';

describe('gallery layout', () => {
  it('reads a known layout and falls back to a grid', () => {
    expect(parseGalleryLayout('carousel')).toBe('carousel');
    expect(parseGalleryLayout('thumbnails')).toBe('thumbnails');
    expect(parseGalleryLayout('mosaic')).toBe('grid');
    expect(parseGalleryLayout(null)).toBe('grid');
  });
});

describe('moving a gallery image', () => {
  const images = ['a', 'b', 'c'];

  it('moves an image back or forward one place', () => {
    expect(moveGalleryImage(images, 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveGalleryImage(images, 1, 1)).toEqual(['a', 'c', 'b']);
  });

  it('keeps the order when the image would leave the gallery', () => {
    expect(moveGalleryImage(images, 0, -1)).toEqual(images);
    expect(moveGalleryImage(images, 2, 1)).toEqual(images);
  });
});
