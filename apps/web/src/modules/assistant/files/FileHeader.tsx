import type { AgentFile } from '@erxes/core-contract';
import { IconDownload, IconTrash } from '@tabler/icons-react';
import { Badge, Button, buttonVariants, IconTip, useFormat } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { sizeLabel } from '../attachments';
import { useDeleteFile } from './useAgentFiles';

export interface PreviewProps {
  file: AgentFile;
  onDeleted: () => void;
}

/** What a file is, with its download and delete; `download` replaces the plain download. */
export const FileHeader = ({
  file,
  onDeleted,
  download,
}: PreviewProps & { download?: ReactNode }) => {
  const { t } = useTranslation('assistant');
  const { relative, dateTime } = useFormat();
  const { deleting, remove } = useDeleteFile(onDeleted);
  const labels = { download: t('files.download', 'Download'), delete: t('files.delete', 'Delete') };

  return (
    <header className="flex shrink-0 items-start gap-2 border-b px-4 py-2.5">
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
      {download ?? (
        <IconTip label={labels.download}>
          <a
            href={file.downloadPath}
            download
            aria-label={labels.download}
            className={buttonVariants({ variant: 'ghost', tone: 'muted', size: 'icon' })}
          >
            <IconDownload />
          </a>
        </IconTip>
      )}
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
