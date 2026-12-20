import type { AgentFile } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconArrowLeft, IconDownload, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  buttonVariants,
  IconTip,
  ScrollArea,
  Spinner,
  ToggleGroup,
  useFormat,
} from 'erxes-ui';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { fileDownloadUrl } from '~/lib/files';
import { sizeLabel } from '../attachments';
import { CopyButton } from '../CopyButton';
import { FileIcon } from './FileIcon';
import { formattedJson, type PreviewKind, previewKindOf } from './fileTree';
import { useDeleteFile } from './useAgentFiles';

const Markdown = lazy(async () => ({ default: (await import('../Markdown')).Markdown }));

const Header = ({
  file,
  onBack,
  onDeleted,
}: {
  file: AgentFile;
  onBack: (() => void) | null;
  onDeleted: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const { relative, dateTime } = useFormat();
  const { deleting, remove } = useDeleteFile(onDeleted);
  const labels = { back: t('files.back', 'Back to files'), delete: t('files.delete', 'Delete') };
  const download = t('files.download', 'Download');

  return (
    <header className="flex shrink-0 items-start gap-2 border-b px-4 py-2.5">
      {onBack && (
        <Button
          variant="ghost"
          size="icon"
          tone="muted"
          aria-label={labels.back}
          className="-ml-2"
          onClick={onBack}
        >
          <IconArrowLeft />
        </Button>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-sm font-semibold break-words">{file.path.split('/').join(' / ')}</h2>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{sizeLabel(file.size)}</span>
          <span aria-hidden>·</span>
          <time dateTime={file.updatedAt} title={dateTime(file.updatedAt)}>
            {t('files.updated', 'Updated {{when}}', { when: relative(file.updatedAt) })}
          </time>
          {file.writtenBySubagent !== null && (
            <Badge variant="secondary" size="sm" className="max-w-full">
              <span className="truncate">
                {t('files.by-subagent', 'Sub-agent: {{title}}', { title: file.writtenBySubagent })}
              </span>
            </Badge>
          )}
        </div>
      </div>
      <IconTip label={download}>
        <a
          href={file.downloadPath}
          download
          aria-label={download}
          className={buttonVariants({ variant: 'ghost', tone: 'muted', size: 'icon' })}
        >
          <IconDownload />
        </a>
      </IconTip>
      <IconTip label={labels.delete}>
        <Button
          variant="ghost"
          size="icon"
          tone="muted"
          aria-label={labels.delete}
          disabled={deleting}
          onClick={() => remove(file)}
        >
          <IconTrash />
        </Button>
      </IconTip>
    </header>
  );
};

/** A file the browser cannot show as text, such as a spreadsheet: what it is, and its download. */
const InfoCard = ({ file }: { file: AgentFile }) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-xl border bg-card p-6 text-center">
        <span className="flex size-12 items-center justify-center rounded-xl bg-muted">
          <FileIcon path={file.path} className="size-6" />
        </span>
        <p className="text-sm">
          {file.summary ?? t('files.no-preview', 'This file has no preview here.')}
        </p>
        <p className="text-xs text-muted-foreground">{sizeLabel(file.size)}</p>
        <a
          href={file.downloadPath}
          download
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <IconDownload aria-hidden />
          {t('files.download', 'Download')}
        </a>
      </div>
    </div>
  );
};

const RawText = ({ text }: { text: string }) => (
  <ScrollArea.Root className="min-h-0 flex-1">
    <ScrollArea.Viewport>
      <pre className="w-max min-w-full p-4 font-mono text-xs leading-relaxed">{text}</pre>
    </ScrollArea.Viewport>
    <ScrollArea.Bar />
    <ScrollArea.Bar orientation="horizontal" />
  </ScrollArea.Root>
);

type Shown = 'preview' | 'raw';

const TextPreview = ({
  kind,
  text,
  truncated,
}: {
  kind: PreviewKind;
  text: string;
  truncated: boolean;
}) => {
  const { t } = useTranslation('assistant');
  const [shown, setShown] = useState<Shown>('preview');
  const raw = shown === 'raw';

  const labels: Record<Shown, string> = {
    preview: t('files.preview', 'Preview'),
    raw: t('files.raw', 'Raw'),
  };

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 px-4 pt-2">
        {kind !== 'text' && (
          <ToggleGroup
            variant="outline"
            aria-label={t('files.view', 'How the file is shown')}
            value={[shown]}
            onValueChange={([next]) => {
              if (next) setShown(next);
            }}
          >
            <ToggleGroup.Item value="preview">{labels.preview}</ToggleGroup.Item>
            <ToggleGroup.Item value="raw">{labels.raw}</ToggleGroup.Item>
          </ToggleGroup>
        )}
        {truncated && (
          <p className="min-w-0 text-xs text-muted-foreground">
            {t('files.cut', 'Only the first 256 KB is shown. Download the file to see all of it.')}
          </p>
        )}
        <span className="ml-auto">
          <CopyButton text={text} />
        </span>
      </div>
      {kind === 'markdown' && !raw ? (
        <ScrollArea className="min-h-0 flex-1" fitWidth>
          <div className="max-w-3xl px-4 pt-4 pb-8">
            <Suspense fallback={<Spinner />}>
              <Markdown text={text} streaming={false} />
            </Suspense>
          </div>
        </ScrollArea>
      ) : (
        <RawText text={kind === 'json' && !raw ? formattedJson(text) : text} />
      )}
    </>
  );
};

const Picture = ({ file }: { file: AgentFile }) => (
  <div className="flex min-h-0 flex-1 items-center justify-center bg-muted/40 p-6">
    <img
      src={fileDownloadUrl(file.fileId)}
      alt={file.summary ?? file.path}
      className="max-h-full max-w-full rounded-md object-contain"
    />
  </div>
);

const Body = ({ file }: { file: AgentFile }) => {
  const kind = previewKindOf(file);

  const content = useQuery(
    orpc.assistant.fileContent.queryOptions({
      input: { id: file.id },
      // A file written again keeps its id and gets a new stored file.
      queryKey: orpc.assistant.fileContent.queryKey({ input: { id: file.id } }).concat(file.fileId),
      enabled: kind !== 'picture',
    }),
  );

  if (kind === 'picture') return <Picture file={file} />;

  return (
    <QueryState query={content}>
      {(read) =>
        read.previewable ? (
          <TextPreview kind={kind} text={read.text} truncated={read.truncated} />
        ) : (
          <InfoCard file={file} />
        )
      }
    </QueryState>
  );
};

/** One file beside the tree, or on a phone in its place: what it is, then what it holds. */
export const FilePreview = ({
  file,
  onBack,
  onDeleted,
}: {
  file: AgentFile;
  onBack: (() => void) | null;
  onDeleted: () => void;
}) => (
  <section aria-label={file.path} className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
    <Header file={file} onBack={onBack} onDeleted={onDeleted} />
    <Body file={file} />
  </section>
);
