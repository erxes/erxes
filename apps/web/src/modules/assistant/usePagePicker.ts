import { ASSISTANT_SELECTIONS_MAX, type AssistantSelection } from '@erxes/core-contract';
import { useToast } from 'erxes-ui';
import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { uploadErrorMessage, uploadFile } from '~/lib/files';
import { Capture } from './pageSelection';
import { pickerName, PICK_RESULT } from './pickerTab';

export interface Picked {
  key: string;
  title: string;
  image: Blob;
  selection: AssistantSelection | null;
  place: Capture['place'];
}

const useSelectionTab = (
  remaining: number,
  textarea: RefObject<HTMLTextAreaElement | null>,
  onPick: (part: Capture) => void,
) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const [tab, setTab] = useState<Window | null>(null);

  const accept = useEffectEvent((data: unknown) => {
    const result = z
      .object({ type: z.literal(PICK_RESULT), parts: Capture.array().max(remaining) })
      .safeParse(data);

    if (result.success) {
      for (const part of result.data.parts) onPick(part);
    } else {
      toast({
        variant: 'destructive',
        title: t('select.failed', 'Could not select that part of the page'),
      });
    }

    setTab(null);
    window.focus();
    textarea.current?.focus();
  });

  useEffect(() => {
    if (!tab) return undefined;

    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== tab || event.origin !== window.location.origin) return;

      if (
        typeof event.data !== 'object' ||
        !event.data ||
        !('type' in event.data) ||
        event.data.type !== PICK_RESULT
      )
        return;

      accept(event.data);
    };

    window.addEventListener('message', receive);

    return () => {
      window.removeEventListener('message', receive);
      tab.close();
    };
  }, [tab]);

  const start = () => {
    if (tab && !tab.closed) {
      tab.focus();

      return;
    }

    const view = window.open(window.location.href, pickerName(remaining));

    if (view) setTab(view);
    else
      toast({
        variant: 'destructive',
        title: t('select.blocked', 'Allow pop-ups to open the selection tab.'),
      });
  };

  return { start, close: () => setTab(null) };
};

export const usePagePicker = (
  textarea: RefObject<HTMLTextAreaElement | null>,
  limit = ASSISTANT_SELECTIONS_MAX,
) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const [items, setItems] = useState<Picked[]>([]);

  const attach = async ({ selection, image, place }: Capture) => {
    const { id: key, title } = selection;
    setItems((current) => [...current, { key, title, image, selection: null, place }]);

    try {
      const stored = await uploadFile(image);
      setItems((current) =>
        current.map((item) =>
          item.key === key ? { ...item, selection: { ...selection, snapshot: stored.id } } : item,
        ),
      );
    } catch (error) {
      setItems((current) => current.filter((item) => item.key !== key));
      toast({
        variant: 'destructive',
        title: t('select.failed', 'Could not select that part of the page'),
        description: uploadErrorMessage(error),
      });
    }
  };

  const { start, close } = useSelectionTab(
    limit - items.length,
    textarea,
    (part) => void attach(part),
  );

  return {
    start,
    items,
    full: items.length >= limit,
    capturing: items.some((item) => item.selection === null),
    selections: items.flatMap((item) => (item.selection ? [item.selection] : [])),
    remove: (key: string) => setItems((current) => current.filter((item) => item.key !== key)),
    clear: () => {
      close();
      setItems([]);
    },
  };
};

export type PagePicker = ReturnType<typeof usePagePicker>;
