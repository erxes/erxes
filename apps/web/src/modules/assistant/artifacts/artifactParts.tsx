import type { AssistantArtifact, AssistantArtifactFormat } from '@erxes/core-contract';
import {
  IconChartBar,
  IconDownload,
  IconFileText,
  IconTable,
  type Icon,
} from '@tabler/icons-react';
import { Button, cn, DropdownMenu, IconTip, ScrollArea, useToast } from 'erxes-ui';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { CopyButton } from '../CopyButton';
import { Markdown } from '../Markdown';
import { CsvTable, HtmlFrame } from './ArtifactPreview';
import { csvRows } from './csvRows';
import {
  type ArtifactDownload,
  DOWNLOADS,
  downloadArtifact,
  isBlankPage,
  type ReadyArtifact,
} from './downloads';
import { isPage } from './reportDocument';

export const ARTIFACT_ICONS: Record<AssistantArtifactFormat, Icon> = {
  report: IconChartBar,
  html: IconChartBar,
  csv: IconTable,
  markdown: IconFileText,
};

const TILE_TONES: Record<AssistantArtifactFormat, string> = {
  report: 'bg-primary/10 text-primary-text',
  html: 'bg-primary/10 text-primary-text',
  csv: 'bg-(--success)/10 text-(--success-text)',
  markdown: 'bg-(--info)/10 text-(--info-text)',
};

const ArtifactTile = ({
  format,
  size = 'md',
}: {
  format: AssistantArtifactFormat;
  size?: 'sm' | 'md';
}) => {
  const FormatIcon = ARTIFACT_ICONS[format];

  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg',
        size === 'sm' ? 'size-7' : 'size-9',
        TILE_TONES[format],
      )}
    >
      <FormatIcon className="size-4" />
    </span>
  );
};

/** The file's tile, title and kind (or `detail`), as every place that shows a file heads it. */
export const ArtifactHeading = ({
  artifact,
  title,
  detail,
  size,
}: {
  artifact: AssistantArtifact;
  title?: React.ReactNode;
  detail?: string | undefined;
  size?: 'sm' | 'md';
}) => {
  const kind = useArtifactKind(artifact);

  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <ArtifactTile format={artifact.format} size={size} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        {title ?? <span className="truncate text-sm font-medium">{artifact.title}</span>}
        <span className="truncate text-xs text-muted-foreground">{detail ?? kind}</span>
      </span>
    </span>
  );
};

/** Copy the file's text: the table as CSV, the document as Markdown. A report has no text to copy. */
export const CopyArtifact = ({
  artifact,
  ready,
}: {
  artifact: AssistantArtifact;
  ready: ReadyArtifact;
}) => (isPage(artifact.format) ? null : <CopyButton text={ready.content} />);

export const kindLabel = (format: AssistantArtifactFormat, t: TFunction<'assistant'>) =>
  ({
    report: t('artifact.html', 'Report'),
    html: t('artifact.html', 'Report'),
    csv: t('artifact.csv', 'Table'),
    markdown: t('artifact.markdown', 'Document'),
  })[format];

/** What a file is, and for a table how many rows it has: "Table · 12 rows". */
const useArtifactKind = (artifact: AssistantArtifact) => {
  const { t } = useTranslation('assistant');

  return artifact.format === 'csv'
    ? t('artifact.rows', '{{kind}} · {{count}} rows', {
        kind: kindLabel('csv', t),
        count: Math.max(0, csvRows(artifact.content).length - 1),
      })
    : kindLabel(artifact.format, t);
};

const downloadLabel = (kind: ArtifactDownload, t: TFunction<'assistant'>) =>
  ({
    pdf: t('artifact.pdf', 'Print or save as PDF'),
    html: t('artifact.download-html', 'HTML file'),
    xlsx: t('artifact.download-xlsx', 'Excel workbook (.xlsx)'),
    csv: t('artifact.download-csv', 'CSV file'),
    docx: t('artifact.download-docx', 'Word document (.docx)'),
    md: t('artifact.download-md', 'Markdown file'),
  })[kind];

export const DownloadMenu = ({
  artifact,
  ready,
}: {
  artifact: AssistantArtifact;
  ready: ReadyArtifact;
}) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const label = t('artifact.download', 'Download');

  const save = (kind: ArtifactDownload) =>
    void downloadArtifact(kind, ready).catch(() =>
      toast({
        variant: 'destructive',
        title: t('artifact.download-failed', 'Could not create the file'),
      }),
    );

  if (isBlankPage(artifact, ready)) return null;

  return (
    <DropdownMenu>
      <IconTip label={label}>
        <DropdownMenu.Trigger
          aria-label={label}
          disabled={!ready.settled}
          render={<Button variant="ghost" size="icon" tone="muted" />}
        >
          <IconDownload className="size-4" />
        </DropdownMenu.Trigger>
      </IconTip>
      <DropdownMenu.Content align="end" className="min-w-48">
        {DOWNLOADS[artifact.format].map((kind) => (
          <DropdownMenu.Item key={kind} onClick={() => save(kind)}>
            {downloadLabel(kind, t)}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/**
 * Where an opened file scrolls. The box takes focus, so the keyboard scrolls a long report
 * too. A table keeps its columns and scrolls across; a page or a document wraps to the box.
 */
export const FileScroll = ({
  format,
  children,
}: {
  format: AssistantArtifactFormat;
  children: React.ReactNode;
}) => (
  <ScrollArea.Root className="min-h-0 flex-1">
    <ScrollArea.Viewport fitWidth={format !== 'csv'}>{children}</ScrollArea.Viewport>
    <ScrollArea.Bar />
    <ScrollArea.Bar orientation="horizontal" />
  </ScrollArea.Root>
);

/** A report whose source this app cannot read: say so in place of a blank page. */
const Unreadable = () => {
  const { t } = useTranslation('assistant');

  return (
    <p className="px-6 py-10 text-center text-sm text-muted-foreground">
      {t('artifact.unreadable', 'This report can’t be shown. Ask the assistant to write it again.')}
    </p>
  );
};

export const ArtifactPreview = ({
  artifact,
  rows,
  html,
  limit,
}: {
  artifact: AssistantArtifact;
  rows: string[][];
  html: string;
  limit?: number;
}) => {
  switch (artifact.format) {
    case 'report':
    case 'html':
      return html === '' ? <Unreadable /> : <HtmlFrame title={artifact.title} html={html} />;
    case 'csv':
      return <CsvTable rows={rows} limit={limit} label={artifact.title} />;
    case 'markdown':
      // The card shows the first lines; opened, the document reads as a page.
      return (
        <div className={limit === undefined ? 'mx-auto max-w-3xl px-6 py-6 sm:px-10' : 'p-3'}>
          <Markdown text={artifact.content} streaming={false} />
        </div>
      );
  }
};
