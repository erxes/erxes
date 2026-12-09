import { IconCamera, IconUser, IconX } from '@tabler/icons-react';
import { Avatar, type AvatarProps, cn, readImage, useUpload } from 'erxes-ui';
import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { initials } from './UserAvatar';

const isStoredAddress = (url: string) => url !== '' && !/^(data|blob):/.test(url);

const firstImage = (files: FileList | null) => {
  const image = Array.from(files ?? []).find((file) => file.type.startsWith('image/'));

  if (!image) return null;

  const list = new DataTransfer();

  list.items.add(image);

  return list.files;
};

type Pending = { preview?: string; url?: string };

type SaveAvatar = (url: string | null) => unknown;

const usePictureUpload = (src: string | null | undefined, onSave: SaveAvatar) => {
  const { isLoading, upload } = useUpload();
  const [pending, setPending] = useState<Pending | null>(null);

  const start = (files: FileList | null) => {
    const image = firstImage(files);

    if (!image || isLoading) return;

    setPending({});
    upload({
      files: image,
      afterRead: ({ result }) => {
        if (typeof result === 'string') {
          setPending((current) => current && { ...current, preview: result });
        }
      },
      afterUpload: ({ response }) => {
        if (!isStoredAddress(response)) return;

        setPending((current) => ({ ...current, url: response }));
        Promise.resolve(onSave(response)).catch(() => setPending(null));
      },
    });
  };

  const remove = () => {
    setPending(null);
    onSave(null);
  };

  const settle = () => {
    if (pending?.url !== undefined && pending.url === src) setPending(null);
  };

  const preview = pending && (isLoading || pending.url) ? pending.preview : undefined;

  return { uploading: isLoading, preview, start, remove, settle };
};

const Picture = ({
  src,
  name,
  preview,
  onLoad,
}: {
  src?: string | null;
  name?: string;
  preview?: string;
  onLoad?: () => void;
}) => (
  <>
    <Avatar.Image src={readImage(src)} onLoad={onLoad} />
    <Avatar.Fallback aria-hidden>
      {name ? initials(name) : <IconUser className="size-4" />}
    </Avatar.Fallback>
    {preview && <img src={preview} alt="" className="absolute inset-0 size-full object-cover" />}
  </>
);

const RemoveBadge = ({ label, onRemove }: { label: string; onRemove: () => void }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onRemove}
    className="absolute -top-1 -right-1 flex size-4 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground opacity-0 shadow-sm transition-opacity outline-offset-1 group-focus-within/picker:opacity-100 group-hover/picker:opacity-100 pointer-coarse:opacity-100 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
  >
    <IconX className="size-3" />
  </button>
);

const PickButton = ({
  label,
  uploading,
  dragging,
  onPick,
  children,
}: {
  label: string;
  uploading: boolean;
  dragging: boolean;
  onPick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-busy={uploading}
    disabled={uploading}
    onClick={onPick}
    className={cn(
      'group relative block size-full cursor-pointer rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-progress',
      dragging && 'outline-2 outline-primary',
    )}
  >
    {children}
    {!uploading && (
      <span
        aria-hidden
        className={cn(
          'absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100',
          dragging && 'opacity-100',
        )}
      >
        <IconCamera className="size-4" />
      </span>
    )}
  </button>
);

type AvatarEditorProps = {
  src?: string | null;
  name?: string;
  onSave: SaveAvatar;
  canEdit?: boolean;
  size?: AvatarProps['size'];
  className?: string;
};

const AvatarPicker = ({ src, name, onSave, size, className }: AvatarEditorProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'avatar' });
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { uploading, preview, start, remove, settle } = usePictureUpload(src, onSave);

  return (
    <div
      className={cn('group/picker relative size-7 flex-none', className)}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(!uploading);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        start(event.dataTransfer.files);
      }}
    >
      <PickButton
        label={t('change', 'Change picture')}
        uploading={uploading}
        dragging={dragging}
        onPick={() => inputRef.current?.click()}
      >
        <Avatar size={size} className="size-full">
          <Picture src={src} name={name} preview={preview} onLoad={settle} />
        </Avatar>
      </PickButton>
      {uploading && (
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-1 animate-spin rounded-full border-2 border-primary/20 border-t-primary"
        />
      )}
      {src && !uploading && <RemoveBadge label={t('remove', 'Remove picture')} onRemove={remove} />}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          start(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
};

export const AvatarEditor = ({ canEdit = true, size = 'lg', ...props }: AvatarEditorProps) =>
  canEdit ? (
    <AvatarPicker size={size} {...props} />
  ) : (
    <Avatar size={size} className={cn('size-7 flex-none', props.className)}>
      <Picture src={props.src} name={props.name} />
    </Avatar>
  );
