import type { AssistantArtifact } from '@erxes/core-contract';
import { IconArrowsMaximize, IconLayoutSidebarRight } from '@tabler/icons-react';
import { Button, cn, Dialog, IconTip } from 'erxes-ui';
import { use, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ARTIFACT_ICONS,
  ArtifactPreview,
  DownloadMenu,
  kindLabel,
  useArtifactKind,
  useReadyArtifact,
} from './artifactParts';
import { type ArtifactCanvasControl, ArtifactCanvasContext } from './canvasContext';

const CARD_ROWS = 6;

const FullView = ({
  artifact,
  open,
  onOpenChange,
  actions,
  children,
}: {
  artifact: AssistantArtifact;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: React.ReactNode;
  children: React.ReactNode;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="flex max-h-lightbox flex-col sm:max-w-4xl">
        <Dialog.HeaderCombined title={artifact.title} description={kindLabel(artifact.format, t)} />
        <div className="absolute top-3 right-14">{actions}</div>
        <div className="min-h-0 flex-1 overflow-auto rounded-md border">{children}</div>
      </Dialog.Content>
    </Dialog>
  );
};

const ArtifactCard = ({ artifact }: { artifact: AssistantArtifact }) => {
  const { t } = useTranslation('assistant');
  const printed = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const { ready, rows, html } = useReadyArtifact(artifact, printed);
  const FormatIcon = ARTIFACT_ICONS[artifact.format];
  const kind = useArtifactKind(artifact);
  const openLabel = t('artifact.open', 'Open');

  return (
    <section
      aria-label={artifact.title}
      className="overflow-hidden rounded-lg border bg-background"
    >
      <header className="flex items-center gap-2 border-b py-1.5 pr-1.5 pl-3">
        <FormatIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{artifact.title}</span>
          <span className="truncate text-xs text-muted-foreground">{kind}</span>
        </span>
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
        <DownloadMenu artifact={artifact} ready={ready} />
      </header>
      <div ref={printed} className="max-h-64 overflow-hidden">
        <ArtifactPreview artifact={artifact} rows={rows} html={html} limit={CARD_ROWS} />
      </div>
      <FullView
        artifact={artifact}
        open={open}
        onOpenChange={setOpen}
        actions={<DownloadMenu artifact={artifact} ready={ready} />}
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
  const FormatIcon = ARTIFACT_ICONS[artifact.format];
  const kind = useArtifactKind(artifact);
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
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <FormatIcon aria-hidden className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{artifact.title}</span>
        <span className="truncate text-xs text-muted-foreground">{kind}</span>
      </span>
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
    <ArtifactCard artifact={artifact} />
  );
};
