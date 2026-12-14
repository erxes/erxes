import type { AssistantArtifact } from '@erxes/core-contract';
import { IconArrowsMaximize, IconLayoutSidebarRight, IconX } from '@tabler/icons-react';
import { Button, buttonVariants, cn, Dialog, IconTip } from 'erxes-ui';
import { use, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArtifactHeading,
  ArtifactPreview,
  CopyArtifact,
  DownloadMenu,
  FileScroll,
  kindLabel,
} from './artifactParts';
import { useReadyArtifact } from './useReadyArtifact';
import { PageThumb } from './ArtifactPreview';
import { type ArtifactCanvasControl, ArtifactCanvasContext } from './canvasContext';
import type { ReadyArtifact } from './downloads';
import { PublishArtifact } from './PublishArtifact';
import { isPage } from './reportDocument';

const CARD_ROWS = 5;

const useClipped = () => {
  const [clipped, setClipped] = useState(false);

  const watch = useCallback((box: HTMLDivElement | null) => {
    if (!box) return undefined;

    const check = () => setClipped(box.scrollHeight > box.clientHeight + 1);
    const observer = new ResizeObserver(check);

    observer.observe(box);
    [...box.children].forEach((child) => observer.observe(child));
    check();

    return () => observer.disconnect();
  }, []);

  return { clipped, watch };
};

const FullView = ({
  artifact,
  ready,
  rowKey,
  open,
  onOpenChange,
  children,
}: {
  artifact: AssistantArtifact;
  ready: ReadyArtifact;
  rowKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) => {
  const { t } = useTranslation('assistant');
  const closeLabel = t('artifact.close', 'Close');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="flex max-h-lightbox flex-col sm:max-w-4xl">
        <header className="flex min-w-0 items-center gap-1">
          <ArtifactHeading
            artifact={artifact}
            title={<Dialog.Title>{artifact.title}</Dialog.Title>}
          />
          <Dialog.Description className="sr-only">
            {kindLabel(artifact.format, t)}
          </Dialog.Description>
          <CopyArtifact artifact={artifact} ready={ready} />
          <PublishArtifact artifact={artifact} ready={ready} rowKey={rowKey} labelled />
          <DownloadMenu artifact={artifact} ready={ready} />
          <IconTip label={closeLabel}>
            <Dialog.Close
              aria-label={closeLabel}
              render={<Button variant="ghost" size="icon" tone="muted" />}
            >
              <IconX className="size-4" />
            </Dialog.Close>
          </IconTip>
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border">
          <FileScroll format={artifact.format}>{children}</FileScroll>
        </div>
      </Dialog.Content>
    </Dialog>
  );
};

const ArtifactCard = ({ artifact, rowKey }: { artifact: AssistantArtifact; rowKey: string }) => {
  const { t } = useTranslation('assistant');
  const printed = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const { ready, rows, html } = useReadyArtifact(artifact, printed);
  const { clipped, watch } = useClipped();
  const openLabel = t('artifact.open', 'Open');
  // A report shows as a picture of its page; the page itself opens at full size.
  const page = isPage(artifact.format) && html !== '';

  return (
    <section
      aria-label={artifact.title}
      className="overflow-hidden rounded-xl border bg-background"
    >
      <header className="flex items-center gap-0.5 border-b bg-muted/40 py-1.5 pr-1.5 pl-2">
        <ArtifactHeading artifact={artifact} />
        <CopyArtifact artifact={artifact} ready={ready} />
        {!page && (
          <IconTip label={openLabel}>
            <Button
              variant="ghost"
              size="icon"
              tone="muted"
              aria-label={openLabel}
              onClick={() => setOpen(true)}
            >
              <IconArrowsMaximize className="size-4" />
            </Button>
          </IconTip>
        )}
        <PublishArtifact artifact={artifact} ready={ready} rowKey={rowKey} />
        <DownloadMenu artifact={artifact} ready={ready} />
      </header>
      {page ? (
        <div className="relative">
          <PageThumb title={artifact.title} html={html} />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="absolute inset-0 flex items-end justify-center bg-linear-to-b from-transparent from-60% to-background pb-2 outline-none focus-visible:shadow-focus"
          >
            <span className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
              {openLabel}
            </span>
          </button>
        </div>
      ) : (
        <div ref={watch} className="relative max-h-48 overflow-hidden">
          <div ref={printed}>
            <ArtifactPreview artifact={artifact} rows={rows} html={html} limit={CARD_ROWS} />
          </div>
          {(clipped || rows.length - 1 > CARD_ROWS) && (
            <div className="absolute inset-x-0 bottom-0 flex h-24 items-end justify-center bg-linear-to-b from-transparent via-background/90 to-background pb-2">
              <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
                {t('artifact.show-all', 'Show all')}
              </Button>
            </div>
          )}
        </div>
      )}
      <FullView
        artifact={artifact}
        ready={ready}
        rowKey={rowKey}
        open={open}
        onOpenChange={setOpen}
      >
        <ArtifactPreview artifact={artifact} rows={rows} html={html} />
      </FullView>
    </section>
  );
};

const ArtifactLine = ({
  artifact,
  rowKey,
  canvas,
}: {
  artifact: AssistantArtifact;
  rowKey: string;
  canvas: ArtifactCanvasControl;
}) => {
  const { t } = useTranslation('assistant');
  const shown = canvas.shown === rowKey;

  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={() => canvas.show(rowKey)}
      className={cn(
        'group/file flex w-full max-w-md items-center gap-3 rounded-xl border bg-background p-2 pr-3 text-left transition-colors outline-none hover:bg-accent focus-visible:shadow-focus',
        shown && 'border-primary bg-accent',
      )}
    >
      <ArtifactHeading artifact={artifact} />
      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
        <IconLayoutSidebarRight aria-hidden className="size-4" />
        {shown ? t('artifact.shown', 'Showing') : t('artifact.show', 'View')}
      </span>
    </button>
  );
};

/** A file the reply made: a line that opens it in the page's canvas, or a card in the side panel. */
export const ArtifactRow = ({
  artifact,
  rowKey,
}: {
  artifact: AssistantArtifact;
  rowKey: string;
}) => {
  const canvas = use(ArtifactCanvasContext);

  return canvas ? (
    <ArtifactLine artifact={artifact} rowKey={rowKey} canvas={canvas} />
  ) : (
    <ArtifactCard artifact={artifact} rowKey={rowKey} />
  );
};
