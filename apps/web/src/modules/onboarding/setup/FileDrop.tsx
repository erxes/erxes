import { IconUpload } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { ATTACH_ACCEPT } from '~/modules/assistant/attachments';
import { UploadTile } from '~/modules/assistant/ComposerAttachments';
import type { Attachments } from '~/modules/assistant/useAttachments';

export const FileDrop = ({ label, attachments }: { label: string; attachments: Attachments }) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        data-over={over || undefined}
        disabled={attachments.full}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          attachments.add([...event.dataTransfer.files]);
        }}
        className="flex items-center justify-center gap-2 rounded-xl border border-dashed bg-background px-4 py-5 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-accent data-over:border-primary data-over:bg-primary/5"
      >
        <IconUpload className="size-4" />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label={label}
        accept={ATTACH_ACCEPT}
        onChange={(event) => {
          attachments.add([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      {attachments.items.length > 0 && (
        <ul aria-label={label} className="flex flex-wrap gap-1.5">
          {attachments.items.map((item) => (
            <UploadTile key={item.key} item={item} onRemove={() => attachments.remove(item.key)} />
          ))}
        </ul>
      )}
    </div>
  );
};
