import { ASSISTANT_FILES_MAX, type AssistantAttachment } from '@erxes/core-contract';
import { useToast } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { uploadErrorMessage, uploadFile } from '~/lib/files';
import { checkFile, type FileCheck, isImage } from './attachments';

interface UploadBase {
  key: string;
  name: string;
  contentType: string;
  size: number;
  image: Blob | null;
}

export type Upload = UploadBase &
  (
    | { status: 'uploading'; progress: number }
    | { status: 'ready'; file: AssistantAttachment }
    | { status: 'failed'; error: string; source: File }
  );

const uploadKey = () => crypto.randomUUID();

const useFileChecks = () => {
  const batch = useRef(0);
  const counted = useRef(0);
  const [pending, setPending] = useState(0);

  const track = (change: number) => {
    counted.current = Math.max(0, counted.current + change);
    setPending(counted.current);
  };

  return {
    checking: pending > 0,
    pending,
    counted: () => counted.current,
    check: async (files: File[]) => {
      const current = batch.current;

      track(files.length);

      const checked = await Promise.all(
        files.map(async (file) => ({ name: file.name, check: await checkFile(file) })),
      );

      if (current !== batch.current) return [];

      track(-files.length);

      return checked;
    },
    cancel: () => {
      batch.current += 1;
      counted.current = 0;
      setPending(0);
    },
  };
};

const useUploads = () => {
  const [items, setItems] = useState<Upload[]>([]);
  const uploads = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const open = uploads.current;

    return () => open.forEach((upload) => upload.abort());
  }, []);

  const update = (key: string, next: (item: UploadBase) => Upload) =>
    setItems((current) => current.map((item) => (item.key === key ? next(item) : item)));

  const send = (key: string, file: File) => {
    const controller = new AbortController();

    uploads.current.set(key, controller);

    uploadFile(file, {
      signal: controller.signal,
      onProgress: (progress) => update(key, (item) => ({ ...item, status: 'uploading', progress })),
    })
      .then((stored) =>
        update(key, (item) => ({
          ...item,
          status: 'ready',
          file: { id: stored.id, name: stored.name, contentType: file.type, size: file.size },
        })),
      )
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          update(key, (item) => ({
            ...item,
            status: 'failed',
            error: uploadErrorMessage(error),
            source: file,
          }));
      })
      .finally(() => uploads.current.delete(key));
  };

  const start = (file: File) => {
    const key = uploadKey();

    const base = {
      key,
      name: file.name,
      contentType: file.type,
      size: file.size,
      image: isImage(file.type) ? file : null,
    };

    setItems((current) => [...current, { ...base, status: 'uploading', progress: 0 }]);
    send(key, file);
  };

  const retry = (item: Upload) => {
    if (item.status !== 'failed') return;

    update(item.key, (base) => ({ ...base, status: 'uploading', progress: 0 }));
    send(item.key, item.source);
  };

  const remove = (key: string) => {
    uploads.current.get(key)?.abort();
    setItems((current) => current.filter((item) => item.key !== key));
  };

  const clear = () => {
    uploads.current.forEach((upload) => upload.abort());
    setItems([]);
  };

  return { items, start, retry, remove, clear };
};

export const useAttachments = () => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const { items, start, retry, remove, clear } = useUploads();
  const checks = useFileChecks();

  const refuse = (title: string) => toast({ variant: 'destructive', title });

  const startChecked = ({ name, check }: { name: string; check: FileCheck }) => {
    if (check.ok) start(check.file);
    else if (check.reason === 'type')
      refuse(t('attach.type', "{{name}} can't be attached", { name }));
    else refuse(t('attach.size', '{{name}} is over {{max}} MB', { name, max: check.maxSizeMb }));
  };

  const add = async (files: File[]) => {
    const room = ASSISTANT_FILES_MAX - items.length - checks.counted();

    if (files.length > room)
      refuse(t('attach.max', 'Attach up to {{max}} files', { max: ASSISTANT_FILES_MAX }));

    const checked = await checks.check(files.slice(0, Math.max(0, room)));

    checked.forEach(startChecked);
  };

  return {
    items,
    add: (files: File[]) => void add(files),
    remove,
    retry,
    full: items.length + checks.pending >= ASSISTANT_FILES_MAX,
    uploading: checks.checking || items.some((item) => item.status === 'uploading'),
    files: items.flatMap((item) => (item.status === 'ready' ? [item.file] : [])),
    clear: () => {
      checks.cancel();
      clear();
    },
  };
};

export type Attachments = ReturnType<typeof useAttachments>;
