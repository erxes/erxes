import {
  type AssistantAttachment,
  AssistantFiles,
  type AssistantMessagePart,
  type AssistantSelection,
  AssistantSelections,
} from '@erxes/core-contract';
import { cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { fileDownloadUrl } from '~/lib/files';
import { isImage, sizeLabel, typeLabel } from './attachments';
import { FileThumb } from './ComposerAttachments';

const CARD =
  'flex h-12 max-w-56 min-w-0 items-center gap-2 rounded-lg border bg-background p-1.5 pr-3 text-xs hover:bg-accent';

export const attachmentsOf = (parts: AssistantMessagePart[]) => ({
  files: parts.flatMap((part) =>
    part.type === 'data-files' ? (AssistantFiles.safeParse(part['data']).data?.files ?? []) : [],
  ),
  selections: parts.flatMap((part) =>
    part.type === 'data-selections'
      ? (AssistantSelections.safeParse(part['data']).data?.selections ?? [])
      : [],
  ),
});

const FileCard = ({ file }: { file: AssistantAttachment }) => (
  <li>
    <a
      href={fileDownloadUrl(file.id)}
      target="_blank"
      rel="noreferrer"
      className={CARD}
      title={file.name}
    >
      {isImage(file.contentType) ? (
        <img
          src={fileDownloadUrl(file.id)}
          alt=""
          className="size-9 shrink-0 rounded-md border object-cover"
        />
      ) : (
        <FileThumb contentType={file.contentType} />
      )}
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{file.name}</span>
        <span className="truncate text-muted-foreground">
          {`${typeLabel(file)} · ${sizeLabel(file.size)}`}
        </span>
      </span>
    </a>
  </li>
);

const SelectionCard = ({ selection }: { selection: AssistantSelection }) => {
  const { t } = useTranslation('assistant');

  return (
    <li>
      <a
        href={fileDownloadUrl(selection.snapshot)}
        target="_blank"
        rel="noreferrer"
        className={CARD}
        title={selection.title}
      >
        <img
          src={fileDownloadUrl(selection.snapshot)}
          alt={t('select.snapshot', 'Snapshot')}
          className="size-9 shrink-0 rounded-md border bg-background object-contain"
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{selection.title}</span>
          <span className="truncate text-muted-foreground">
            {t('select.kind', 'Page selection')}
          </span>
        </span>
      </a>
    </li>
  );
};

export const MessageAttachments = ({
  parts,
  align = 'end',
}: {
  parts: AssistantMessagePart[];
  /** The side its message is on. */
  align?: 'start' | 'end';
}) => {
  const { t } = useTranslation('assistant');
  const { files, selections } = attachmentsOf(parts);

  if (!files.length && !selections.length) return null;

  return (
    <ul
      aria-label={t('attach.list', 'Attached')}
      className={cn('flex flex-wrap gap-1.5', align === 'end' && 'justify-end')}
    >
      {files.map((file) => (
        <FileCard key={file.id} file={file} />
      ))}
      {selections.map((selection) => (
        <SelectionCard key={selection.id} selection={selection} />
      ))}
    </ul>
  );
};
