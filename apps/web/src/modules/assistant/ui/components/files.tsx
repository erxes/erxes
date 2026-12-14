import { FileDropApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { IconPaperclip, IconUpload } from '@tabler/icons-react';
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ATTACH_ACCEPT } from '../../attachments';
import { useFileDrop } from '../../useFileDrop';
import { AttachmentTray } from '../../ComposerAttachments';
import type { Attachments } from '../../useAttachments';
import { useUiHost } from '../host';
import { useAskInput } from './ask';
import { optionalText } from './values';

const DropZone = ({
  files,
  label,
  enabled,
}: {
  files: Attachments;
  label: string | undefined;
  enabled: boolean;
}) => {
  const { t } = useTranslation('assistant');
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const drop = useFileDrop(files.add, enabled && !files.full);

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        hidden
        accept={ATTACH_ACCEPT}
        onChange={(event) => {
          files.add([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={!enabled || files.full}
        data-over={drop.over || undefined}
        onClick={() => input.current?.click()}
        onDragOver={drop.onDragOver}
        onDragLeave={drop.onDragLeave}
        onDrop={drop.onDrop}
        className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed bg-muted/30 px-6 py-10 text-center transition-colors hover:border-primary/50 hover:bg-accent disabled:pointer-events-none disabled:opacity-60 data-over:border-primary data-over:bg-primary/5"
      >
        <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary-text">
          <IconUpload className="size-5" />
        </span>
        <span className="text-sm font-medium">{label ?? t('ui.drop', 'Drop files here')}</span>
        <span className="text-xs text-muted-foreground">
          {t('ui.drop-hint', 'CSV, Excel or PDF · or click to browse')}
        </span>
      </button>
      <AttachmentTray attachments={files} />
    </div>
  );
};

export const FileDrop = createComponentImplementation(FileDropApi, ({ props }) => {
  const { t } = useTranslation('assistant');
  const host = useUiHost();
  const label = optionalText(props.label);

  useAskInput(false);

  if (!host.stage) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <IconPaperclip aria-hidden className="size-4 shrink-0" />
        {label ?? t('ui.attach-below', 'Attach the files below, then press the button.')}
      </p>
    );
  }

  return <DropZone files={host.stage.files} label={label} enabled={host.live} />;
});
