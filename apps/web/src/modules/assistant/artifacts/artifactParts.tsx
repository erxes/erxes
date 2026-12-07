import type { AssistantArtifact, AssistantArtifactFormat } from '@erxes/core-contract';
import {
  IconChartBar,
  IconDownload,
  IconFileText,
  IconTable,
  type Icon,
} from '@tabler/icons-react';
import { Button, cn, DropdownMenu, IconTip, useToast } from 'erxes-ui';
import type { TFunction } from 'i18next';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { CopyButton } from '../CopyButton';
import { Markdown } from '../Markdown';
import { CsvTable, HtmlFrame } from './ArtifactPreview';
import { csvRows } from './csvRows';
import {
  type ArtifactDownload,
  DOWNLOADS,
  downloadArtifact,
  type ReadyArtifact,
} from './downloads';
import { escapeHtml } from './reportDocument';
import { useReferenceLabels } from './useReferenceLabels';

export const ARTIFACT_ICONS: Record<AssistantArtifactFormat, Icon> = {
  html: IconChartBar,
  csv: IconTable,
  markdown: IconFileText,
};

const TILE_TONES: Record<AssistantArtifactFormat, string> = {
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

/** The file's tile, title and kind, as every place that shows a file heads it. */
export const ArtifactHeading = ({
  artifact,
  title,
  size,
}: {
  artifact: AssistantArtifact;
  title?: React.ReactNode;
  size?: 'sm' | 'md';
}) => {
  const kind = useArtifactKind(artifact);

  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <ArtifactTile format={artifact.format} size={size} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        {title ?? <span className="truncate text-sm font-medium">{artifact.title}</span>}
        <span className="truncate text-xs text-muted-foreground">{kind}</span>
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
}) => (artifact.format === 'html' ? null : <CopyButton text={ready.content} />);

export const kindLabel = (format: AssistantArtifactFormat, t: TFunction<'assistant'>) =>
  ({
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

const csvCell = (cell: string) =>
  /[",\n\r]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;

export const useReadyArtifact = (
  artifact: AssistantArtifact,
  printed: RefObject<HTMLElement | null>,
) => {
  const resolve = useReferenceLabels(artifact.content);

  const rows =
    artifact.format === 'csv'
      ? csvRows(artifact.content).map((row) => row.map((cell) => resolve(cell)))
      : [];

  const html = artifact.format === 'html' ? resolve(artifact.content, escapeHtml) : '';

  const ready: ReadyArtifact = {
    title: artifact.title,
    filename: artifact.filename,
    content:
      artifact.format === 'csv'
        ? rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
        : resolve(artifact.content),
    html: () => (artifact.format === 'html' ? html : (printed.current?.innerHTML ?? '')),
  };

  return { ready, rows, html };
};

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

  return (
    <DropdownMenu>
      <IconTip label={label}>
        <DropdownMenu.Trigger
          aria-label={label}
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
    case 'html':
      return <HtmlFrame title={artifact.title} html={html} />;
    case 'csv':
      return <CsvTable rows={rows} limit={limit} label={artifact.title} />;
    case 'markdown':
      return (
        <div className="p-3">
          <Markdown text={artifact.content} streaming={false} />
        </div>
      );
  }
};
