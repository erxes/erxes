import type { AssistantArtifact } from '@erxes/core-contract';
import { IconCheck, IconChevronDown, IconX } from '@tabler/icons-react';
import { Button, DropdownMenu, IconTip } from 'erxes-ui';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ARTIFACT_ICONS,
  ArtifactPreview,
  DownloadMenu,
  useArtifactKind,
  useReadyArtifact,
} from './artifactParts';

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
  onShow: (key: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const FormatIcon = ARTIFACT_ICONS[shown.artifact.format];
  const kind = useArtifactKind(shown.artifact);

  const label = (
    <>
      <FormatIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-col text-left">
        <span className="truncate text-sm font-medium">{shown.artifact.title}</span>
        <span className="truncate text-xs text-muted-foreground">{kind}</span>
      </span>
    </>
  );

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
        {files.map(({ key, artifact }) => {
          const Icon = ARTIFACT_ICONS[artifact.format];

          return (
            <DropdownMenu.Item key={key} onClick={() => onShow(key)}>
              <Icon />
              <span className="min-w-0 flex-1 truncate">{artifact.title}</span>
              {key === shown.key && <IconCheck />}
            </DropdownMenu.Item>
          );
        })}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** The page's canvas: one of the chat's files at full height, with the others a click away. */
export const ArtifactCanvas = ({
  files,
  shown,
  onShow,
  onClose,
}: {
  files: CanvasFile[];
  shown: CanvasFile;
  onShow: (key: string) => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const printed = useRef<HTMLDivElement>(null);
  const { ready, rows, html } = useReadyArtifact(shown.artifact, printed);
  const closeLabel = t('artifact.close', 'Close');

  return (
    <section aria-label={shown.artifact.title} className="flex size-full min-w-0 flex-col bg-card">
      <header className="flex h-14 shrink-0 items-center gap-1 border-b px-2">
        <div className="flex min-w-0 flex-1">
          <FilePicker files={files} shown={shown} onShow={onShow} />
        </div>
        <DownloadMenu artifact={shown.artifact} ready={ready} />
        <IconTip label={closeLabel}>
          <Button
            variant="ghost"
            size="icon"
            tone="muted"
            aria-label={closeLabel}
            onClick={onClose}
          >
            <IconX className="size-4" />
          </Button>
        </IconTip>
      </header>
      <div ref={printed} key={shown.key} className="min-h-0 flex-1 overflow-auto">
        <ArtifactPreview artifact={shown.artifact} rows={rows} html={html} />
      </div>
    </section>
  );
};
