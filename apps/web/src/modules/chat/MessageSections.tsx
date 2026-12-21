import type { ChatSection } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconArrowUpRight, IconPhotoOff, IconPointer } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { cn, Skeleton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useOpenSection } from './sectionJump';

/** The card's width, and the picture's least and most height in it. */
const CARD = 256;

const PICTURE = { min: 48, max: 112 };

/**
 * The picture's height on the card, and whether it is wider than the card shows whole: a long
 * row keeps a readable height and shows its start instead of shrinking to a line.
 */
const pictureFit = ({ width, height }: Pick<ChatSection, 'width' | 'height'>) => {
  const whole = (CARD * height) / width;

  return { height: Math.min(PICTURE.max, Math.max(PICTURE.min, whole)), wide: whole < PICTURE.min };
};

/** The page a part is on, as its address reads without the query. */
const pageName = (path: string) => decodeURIComponent(path.split('?')[0] ?? path);

/**
 * The parts of erxes pages a message points to: a picture of each as it was sent; opening one
 * goes to its page and outlines it there.
 */
export const MessageSections = ({ sections }: { sections: ChatSection[] }) => {
  const { t } = useTranslation('chat');
  const open = useOpenSection();
  const ids = sections.map((section) => section.snapshot);

  const pictures = useQuery(
    orpc.files.list.queryOptions({
      input: ids.length ? { ids: ids.toSorted().join(',') } : skipToken,
      select: (page) => new Map(page.data.map((file) => [file.id, file.url])),
    }),
  );

  if (!sections.length) return null;

  return (
    <ul aria-label={t('sections', 'Parts of the page')} className="flex flex-wrap gap-2">
      {sections.map((section) => {
        const picture = pictures.data?.get(section.snapshot);
        const fit = pictureFit(section);

        return (
          <li key={section.id}>
            <button
              type="button"
              onClick={() => open(section)}
              className="group flex w-64 flex-col overflow-hidden rounded-lg border bg-background text-left transition-colors hover:border-primary/50 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span
                style={{ '--picture-height': `${fit.height}px` }}
                className={cn(
                  'flex h-(--picture-height) items-center overflow-hidden border-b bg-muted',
                  !fit.wide && 'justify-center',
                )}
              >
                {picture && (
                  <img
                    src={picture}
                    alt=""
                    className={fit.wide ? 'h-full w-auto max-w-none' : 'size-full object-contain'}
                  />
                )}
                {!picture && pictures.isError && (
                  <IconPhotoOff
                    aria-label={messageOf(pictures.error)}
                    className="size-5 text-muted-foreground"
                  />
                )}
                {!picture && !pictures.isError && <Skeleton className="size-full" />}
              </span>
              <span className="flex items-center gap-2 px-2.5 py-2">
                <IconPointer aria-hidden className="size-4 shrink-0 text-primary" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">
                    {section.title}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {pageName(section.path)}
                  </span>
                </span>
                <IconArrowUpRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};
