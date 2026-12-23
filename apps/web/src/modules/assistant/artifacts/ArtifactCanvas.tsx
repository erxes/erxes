import type { AssistantArtifact } from '@erxes/core-contract';
import { IconCheck, IconChevronDown } from '@tabler/icons-react';
import { Button, DropdownMenu } from 'erxes-ui';
import { type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ARTIFACT_ICONS,
  ArtifactHeading,
  ArtifactPreview,
  CopyArtifact,
  DownloadMenu,
  FileScroll,
} from './artifactParts';
import { useReadyArtifact } from './useReadyArtifact';
import { PublishArtifact } from './PublishArtifact';

export interface CanvasFile {
  key: string;
  artifact: AssistantArtifact;
}

const FilePicker = ({
  files,
  shown,
  onShow,
}: {
  files: CanvasFile[];
  shown: CanvasFile;
  onShow: (file: CanvasFile) => void;
}) => {
  const { t } = useTranslation('assistant');
  const label = <ArtifactHeading artifact={shown.artifact} size="sm" />;

  if (files.length < 2) return <div className="flex min-w-0 items-center gap-2 px-2">{label}</div>;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        aria-label={t('artifact.files', 'Files in this chat')}
        render={<Button variant="ghost" size="multiline" className="min-w-0 justify-start" />}
      >
        {label}
        <IconChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" className="max-w-80 min-w-56">
        {files.map((file) => {
          const Icon = ARTIFACT_ICONS[file.artifact.format];

          return (
            <DropdownMenu.Item key={file.key} onClick={() => onShow(file)}>
              <Icon />
              <span className="min-w-0 flex-1 truncate">{file.artifact.title}</span>
              {file.key === shown.key && <IconCheck />}
            </DropdownMenu.Item>
          );
        })}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** One of the chat's files at full height, with the others a click away. */
export const ArtifactCanvas = ({
  files,
  shown,
  onShow,
  before,
  after,
}: {
  files: CanvasFile[];
  shown: CanvasFile;
  onShow: (file: CanvasFile) => void;
  /** What its header starts and ends with, where the panel has no bar of its own. */
  before?: ReactNode;
  after?: ReactNode;
}) => {
  const printed = useRef<HTMLDivElement>(null);
  const { ready, rows, html } = useReadyArtifact(shown.artifact, printed);

  return (
    <section
      aria-label={shown.artifact.title}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-card"
    >
      <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        {before}
        <div className="flex min-w-0 flex-1">
          <FilePicker files={files} shown={shown} onShow={onShow} />
        </div>
        <CopyArtifact artifact={shown.artifact} ready={ready} />
        <PublishArtifact
          key={shown.key}
          artifact={shown.artifact}
          ready={ready}
          rowKey={shown.key}
          labelled
        />
        <DownloadMenu artifact={shown.artifact} ready={ready} />
        {after}
      </header>
      <FileScroll key={shown.key} format={shown.artifact.format}>
        <div ref={printed}>
          <ArtifactPreview artifact={shown.artifact} rows={rows} html={html} />
        </div>
      </FileScroll>
    </section>
  );
};
