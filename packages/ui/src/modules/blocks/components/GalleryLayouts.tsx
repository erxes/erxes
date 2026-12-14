import {
  IconCarouselHorizontal,
  IconChevronLeft,
  IconChevronRight,
  IconLayoutBottombar,
  IconLayoutGrid,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from 'erxes-ui/components/button';
import { ToggleGroup } from 'erxes-ui/components/toggle-group';
import { cn } from 'erxes-ui/lib/utils';
import { useCarousel } from 'erxes-ui/modules/attachments/use-carousel';
import {
  GALLERY_LAYOUTS,
  parseGalleryLayout,
  type GalleryImage as GalleryImageValue,
  type GalleryLayout,
} from 'erxes-ui/modules/blocks/utils/galleryImages';
import { GalleryImage } from './GalleryBlockParts';
import { GalleryImageMenu, type GalleryImageActions } from './GalleryImageMenu';

type KeyedImage = { image: GalleryImageValue; key: string };

type GalleryViewProps = {
  images: KeyedImage[];
  columns: number;
  actions: GalleryImageActions;
};

// parseGalleryColumns keeps a gallery at 2 to 4 columns.
const GRID_COLUMNS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
};

const GalleryGrid = ({ images, columns, actions }: GalleryViewProps) => (
  <div className={cn('grid gap-2', GRID_COLUMNS[columns])}>
    {images.map(({ image, key }, index) => (
      <figure key={key} className="flex min-w-0 flex-col gap-1">
        <div className="aspect-square overflow-hidden rounded-md bg-muted">
          <GalleryImageMenu actions={actions} index={index} className="size-full">
            <GalleryImage image={image} />
          </GalleryImageMenu>
        </div>
        {image.caption && (
          <figcaption className="text-sm text-muted-foreground wrap-anywhere">
            {image.caption}
          </figcaption>
        )}
      </figure>
    ))}
  </div>
);

/** The strip under a carousel: every image, the shown one marked. */
const Thumbnails = ({
  images,
  shown,
  onShow,
}: {
  images: KeyedImage[];
  shown: number;
  onShow: (index: number) => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  return (
    // The strip's padding and the unclipped box leave room for the buttons' focus outline, which
    // is drawn 4px outside them; the ring marks the shown image, not focus.
    <div className="flex gap-2 overflow-x-auto p-1">
      {images.map(({ image, key }, index) => (
        <div
          key={key}
          className={cn(
            'size-14 shrink-0 rounded-md bg-muted',
            index === shown ? 'ring-2 ring-primary' : 'opacity-60 hover:opacity-100',
          )}
        >
          <Button
            variant="ghost"
            size="flush"
            className="size-full overflow-hidden rounded-md"
            aria-label={t('show-image', 'Show image {{number}}', { number: index + 1 })}
            aria-current={index === shown || undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onShow(index)}
          >
            <GalleryImage image={image} />
          </Button>
        </div>
      ))}
    </div>
  );
};

/** One image at a time with arrows to step through them, and the thumbnails under it when asked. */
const GalleryCarousel = ({
  images,
  actions,
  thumbnails,
}: GalleryViewProps & { thumbnails: boolean }) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });
  const carousel = useCarousel(images.length, false);
  const current = images[carousel.index];

  if (!current) return null;

  // The moved image stays the one shown. Removing the last one shows the one before it, and the
  // carousel keeps it when images are added after.
  const following: GalleryImageActions = {
    ...actions,
    onMove: (index, by) => {
      actions.onMove(index, by);
      carousel.show(index + by);
    },
    onRemove: (index) => {
      actions.onRemove(index);

      if (index === images.length - 1) carousel.show(Math.max(0, index - 1));
    },
  };

  const arrow = (side: 'previous' | 'next') => (
    <Button
      variant="overlay"
      size="icon"
      className={cn(
        'absolute top-1/2 -translate-y-1/2',
        side === 'previous' ? 'left-2' : 'right-2',
      )}
      aria-label={
        side === 'previous' ? t('previous-image', 'Previous image') : t('next-image', 'Next image')
      }
      onMouseDown={(event) => event.preventDefault()}
      onClick={side === 'previous' ? carousel.prev : carousel.next}
    >
      {side === 'previous' ? <IconChevronLeft /> : <IconChevronRight />}
    </Button>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-video overflow-hidden rounded-md bg-muted">
        <GalleryImageMenu actions={following} index={carousel.index} className="size-full">
          <GalleryImage image={current.image} fit="contain" />
        </GalleryImageMenu>
        {images.length > 1 && (
          <>
            {arrow('previous')}
            {arrow('next')}
            <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-background/70 px-3 py-1 text-xs text-foreground">
              {carousel.index + 1} / {images.length}
            </div>
          </>
        )}
      </div>
      {current.image.caption && (
        <p className="text-center text-sm text-muted-foreground">{current.image.caption}</p>
      )}
      {thumbnails && images.length > 1 && (
        <Thumbnails images={images} shown={carousel.index} onShow={carousel.show} />
      )}
    </div>
  );
};

/** A gallery's images in its layout. */
export const GalleryView = ({ layout, ...props }: GalleryViewProps & { layout: GalleryLayout }) =>
  layout === 'grid' ? (
    <GalleryGrid {...props} />
  ) : (
    <GalleryCarousel {...props} thumbnails={layout === 'thumbnails'} />
  );

const LAYOUT_ICONS = {
  grid: IconLayoutGrid,
  carousel: IconCarouselHorizontal,
  thumbnails: IconLayoutBottombar,
} satisfies Record<GalleryLayout, unknown>;

/** Picks how a gallery lays out its images. */
export const GalleryLayoutPicker = ({
  layout,
  onChange,
}: {
  layout: GalleryLayout;
  onChange: (layout: GalleryLayout) => void;
}) => {
  const { t } = useTranslation('ui', { keyPrefix: 'editor' });

  const names: Record<GalleryLayout, string> = {
    grid: t('gallery-layout.grid', 'Grid'),
    carousel: t('gallery-layout.carousel', 'Carousel'),
    thumbnails: t('gallery-layout.thumbnails', 'Carousel with thumbnails'),
  };

  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      value={[layout]}
      onValueChange={([next]) => {
        if (next) onChange(parseGalleryLayout(next));
      }}
    >
      {GALLERY_LAYOUTS.map((option) => {
        const Icon = LAYOUT_ICONS[option];

        return (
          <ToggleGroup.Item
            key={option}
            value={option}
            aria-label={names[option]}
            title={names[option]}
            onMouseDown={(event) => event.preventDefault()}
          >
            <Icon />
          </ToggleGroup.Item>
        );
      })}
    </ToggleGroup>
  );
};
