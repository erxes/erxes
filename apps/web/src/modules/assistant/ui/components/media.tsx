import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { VideoApi } from '@erxes/assistant-catalog';
import { IconDownload, IconPlayerPlay } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { textOf } from './values';

const safeMediaUrl = (raw: string): string | null => {
  const url = raw.trim();

  if (url.startsWith('/core/v1/files/')) return url;

  try {
    const parsed = new URL(url);

    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
};

const downloadHref = (url: string) => {
  if (!url.startsWith('/core/v1/files/')) return url;

  return url.includes('?')
    ? url.includes('download=1')
      ? url
      : `${url}&download=1`
    : `${url}?download=1`;
};

const ASPECT_CLASS = {
  '16:9': 'a2-video-16x9',
  '9:16': 'a2-video-9x16',
  '1:1': 'a2-video-1x1',
} as const;

export const Video = createComponentImplementation(VideoApi, ({ props }) => {
  const { t } = useTranslation('assistant');
  const url = safeMediaUrl(textOf(props.url));
  const poster = props.poster ? safeMediaUrl(textOf(props.poster)) : null;
  const title = props.title ? textOf(props.title).trim() : '';
  const caption = props.caption ? textOf(props.caption).trim() : '';
  const aspect = props.aspect ?? '16:9';

  if (!url) return null;

  return (
    <figure className="a2-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--a2-border) px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-grid size-6 shrink-0 place-items-center rounded-full bg-(--a2-accent-soft) text-(--a2-accent-ink)">
            <IconPlayerPlay aria-hidden className="size-3.5" />
          </span>
          <figcaption className="truncate text-xs font-semibold tracking-tight text-(--a2-ink)">
            {title || t('ui.video', 'Video')}
          </figcaption>
          {caption && (
            <span className="rounded-full border border-(--a2-border) bg-(--a2-surface-sunk) px-2 py-0.5 font-mono text-2xs text-(--a2-ink-muted) tabular-nums">
              {caption}
            </span>
          )}
        </div>
        <a
          href={downloadHref(url)}
          download
          className="a2-btn a2-btn-default min-h-7 px-2.5 text-xs"
        >
          <IconDownload aria-hidden className="size-3.5" />
          {t('ui.download', 'Download')}
        </a>
      </div>
      <div className="bg-(--a2-surface-sunk) p-2">
        <div className={cn('a2-video-frame', ASPECT_CLASS[aspect])}>
          <video
            controls
            playsInline
            preload="metadata"
            src={url}
            poster={poster ?? undefined}
            className="block h-full w-full object-contain"
          >
            <track kind="captions" />
          </video>
        </div>
      </div>
    </figure>
  );
});
