import { ASSISTANT_TEXT_MAX } from '@erxes/core-contract';
import { type ClipboardEvent, type DragEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const filesOf = (transfer: DataTransfer) => [...transfer.files];

const isJson = (text: string) => {
  try {
    JSON.parse(text);

    return true;
  } catch {
    return false;
  }
};

const pastedFile = (pasted: string, name: string) =>
  isJson(pasted)
    ? new File([pasted], `${name}.json`, { type: 'application/json' })
    : new File([pasted], `${name}.txt`, { type: 'text/plain' });

const pastedFiles = (event: ClipboardEvent<HTMLTextAreaElement>, name: string) => {
  if (event.clipboardData.files.length) return filesOf(event.clipboardData);

  const pasted = event.clipboardData.getData('text/plain');
  const { value, selectionStart, selectionEnd } = event.currentTarget;
  const length = value.length - (selectionEnd - selectionStart) + pasted.length;

  return length > ASSISTANT_TEXT_MAX ? [pastedFile(pasted, name)] : [];
};

const hasFiles = (event: globalThis.DragEvent) =>
  event.dataTransfer?.types.includes('Files') ?? false;

/** Files are being dragged over the window: frames stop taking pointer events so drops reach the chat. */
const useDraggingFiles = () => {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const enter = (event: globalThis.DragEvent) => {
      if (hasFiles(event)) setDragging(true);
    };

    const leave = (event: globalThis.DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };

    const end = () => setDragging(false);

    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', end);
    window.addEventListener('dragend', end);

    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', end);
      window.removeEventListener('dragend', end);
    };
  }, []);

  return dragging;
};

/** Files dropped on an element, or pasted into its message box, go to `add`. */
export const useFileDrop = (add: (files: File[]) => void, enabled: boolean) => {
  const { t } = useTranslation('assistant');
  const [over, setOver] = useState(false);
  const dragging = useDraggingFiles();

  return {
    over: enabled && over,
    dragging: enabled && dragging,
    onDragOver: (event: DragEvent) => {
      if (!enabled || !event.dataTransfer.types.includes('Files')) return;

      event.preventDefault();
      setOver(true);
    },
    onDragLeave: (event: DragEvent) => {
      const into = event.relatedTarget;

      if (!(into instanceof Node && event.currentTarget.contains(into))) setOver(false);
    },
    onDrop: (event: DragEvent) => {
      setOver(false);

      if (!enabled || !event.dataTransfer.files.length) return;

      event.preventDefault();
      add(filesOf(event.dataTransfer));
    },
    onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => {
      const files = enabled ? pastedFiles(event, t('attach.pasted', 'Pasted text')) : [];

      if (!files.length) return;

      event.preventDefault();
      add(files);
    },
  };
};
