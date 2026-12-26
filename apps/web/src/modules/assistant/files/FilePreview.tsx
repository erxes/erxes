import type { AgentFile } from '@erxes/core-contract';
import { IconDownload } from '@tabler/icons-react';
import { buttonVariants, ScrollArea, Spinner, ToggleGroup } from 'erxes-ui';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { lazyNamed } from '~/lib/lazyNamed';
import { fileDownloadUrl } from '~/lib/files';
import { sizeLabel } from '../attachments';
import { CopyButton } from '../CopyButton';
import { FileIcon } from './FileIcon';
import { formattedJson, type PreviewKind, previewKindOf } from './fileTreeModel';
import { FileHeader, type PreviewProps } from './FileHeader';
import { useFileContent } from './useAgentFiles';

const ReportFile = lazyNamed(() => import('./ReportFile'), 'ReportFile');

const Markdown = lazy(async () => ({ default: (await import('../Markdown')).Markdown }));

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

  const content = useFileContent(file, kind !== 'picture');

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

/** One file: what it is, then what it holds. */
export const FilePreview = ({ file, onDeleted }: PreviewProps) => (
  <section aria-label={file.path} className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
    {previewKindOf(file) === 'report' ? (
      <Suspense fallback={<Spinner className="mx-auto my-8" />}>
        <ReportFile file={file} onDeleted={onDeleted} />
      </Suspense>
    ) : (
      <>
        <FileHeader file={file} onDeleted={onDeleted} />
        <Body file={file} />
      </>
    )}
  </section>
);
