import { z } from 'zod';
import { jsonOf } from 'erxes-ui/utils/json';

const galleryImageSchema = z.object({
  url: z.string(),
  caption: z.string().optional(),
  /** What the image shows, in words; the caption stands in without one. */
  alt: z.string().optional(),
});

export type GalleryImage = z.infer<typeof galleryImageSchema>;

/** The words of a gallery's image; empty when it has none. */
export type GalleryImageText = { caption: string; alt: string };

/** A gallery block stores its images as a JSON string prop; anything unreadable is no images. */
export const parseGalleryImages = (raw: string): GalleryImage[] => {
  return jsonOf(z.array(galleryImageSchema)).safeParse(raw).data ?? [];
};

/** The stored column count, kept between 2 and 4; 3 when unset. */
export const parseGalleryColumns = (raw: string) =>
  Math.max(2, Math.min(4, Number.parseInt(raw, 10) || 3));

/**
 * How a gallery shows its images: a grid of columns, a carousel of one image at a time, or a
 * carousel over a strip of thumbnails.
 */
export const GALLERY_LAYOUTS = ['grid', 'carousel', 'thumbnails'] as const;

export type GalleryLayout = (typeof GALLERY_LAYOUTS)[number];

/** The stored layout; a grid when unset or unknown. */
export const parseGalleryLayout = (raw: string | null | undefined): GalleryLayout =>
  GALLERY_LAYOUTS.find((layout) => layout === raw) ?? 'grid';

/** The images with the one at `from` moved `by` places, or as they were when that leaves the list. */
export const moveGalleryImage = <T>(images: T[], from: number, by: number): T[] => {
  const to = from + by;
  const moved = images[from];

  if (moved === undefined || to < 0 || to >= images.length) return images;

  const rest = images.filter((_, index) => index !== from);

  return [...rest.slice(0, to), moved, ...rest.slice(to)];
};

/** A key per image that stays put when other images are removed; repeated urls get a counter. */
export const keyGalleryImages = (images: GalleryImage[]) => {
  const seen = new Map<string, number>();

  return images.map((image) => {
    const count = seen.get(image.url) ?? 0;
    seen.set(image.url, count + 1);

    return { image, key: count ? `${image.url}#${count}` : image.url };
  });
};
