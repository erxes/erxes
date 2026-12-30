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
        className="a2-dot-canvas flex w-full flex-col items-center gap-3 rounded-2xl border border-dashed border-(--a2-border-strong) bg-(--a2-surface-sunk) px-6 py-10 text-center transition-all hover:border-(--a2-accent) hover:bg-(--a2-accent-soft) disabled:pointer-events-none disabled:opacity-55 data-over:border-(--a2-accent) data-over:bg-(--a2-accent-soft)"
      >
        <span className="grid size-12 place-items-center rounded-full border border-(--a2-border-strong) bg-(--a2-surface-raised) text-(--a2-accent-ink) shadow-sm">
          <IconUpload className="size-5" stroke={1.9} />
        </span>
        <span className="text-sm font-semibold text-(--a2-ink)">
          {label ?? t('ui.drop', 'Drop files here')}
        </span>
        <span className="text-xs text-(--a2-ink-muted)">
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
      <div className="a2-dot-canvas flex items-center gap-3.5 rounded-2xl border border-dashed border-(--a2-border-strong) bg-(--a2-surface-sunk) px-4 py-4 transition-colors hover:border-(--a2-accent)">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-(--a2-border-strong) bg-(--a2-surface-raised) text-(--a2-accent-ink) shadow-sm">
          <IconPaperclip aria-hidden className="size-4.5" stroke={1.9} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold tracking-tight text-(--a2-ink)">
            {label ?? t('ui.drop', 'Drop files here')}
          </span>
          <span className="text-xs text-(--a2-ink-muted)">
            {t('ui.attach-below', 'Attach the files below, then press the button.')}
          </span>
        </div>
      </div>
    );
  }

  return <DropZone files={host.stage.files} label={label} enabled={host.live} />;
});
