import { ASSISTANT_SELECTIONS_MAX, type AssistantSelection } from '@erxes/core-contract';
import { useToast } from 'erxes-ui';
import { useAtomValue, useStore } from 'jotai';
import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Location, useLocation, useNavigate } from 'react-router-dom';
import { uploadErrorMessage, uploadFile } from '~/lib/files';
import { useLastAppPath } from '~/modules/navigation/useAppTabs';
import type { Capture } from './pageSelection';
import { isChatPage, pickedState, pickingState } from './pickerSession';

export interface Picked {
  key: string;
  title: string;
  image: Blob;
  selection: AssistantSelection | null;
  place: Capture['place'];
}

/** Opens the selection tab: on the page beside the chat or, from a chat's own page, the last app. */
const useStartPicking = () => {
  const store = useStore();
  const navigate = useNavigate();
  const location: Location<unknown> = useLocation();
  const { pathname, search, state } = location;
  const lastAppPath = useLastAppPath();

  return (owner: string, limit: number) => {
    store.set(pickingState, { owner, limit, from: pathname + search, state, result: null });

    if (isChatPage(pathname)) void navigate(lastAppPath());
  };
};

/** The parts of the page a draft (`owner`) carries, and selecting more. */
export const usePagePicker = ({
  owner,
  textarea,
  limit = ASSISTANT_SELECTIONS_MAX,
  initial = [],
}: {
  owner: string;
  textarea: RefObject<HTMLTextAreaElement | null>;
  limit?: number;
  initial?: Picked[];
}) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const [items, setItems] = useState(initial);
  const store = useStore();
  const picked = useAtomValue(pickedState);
  const [taken, setTaken] = useState<Capture[] | null>(null);
  const startPicking = useStartPicking();

  if (picked?.owner === owner && picked.parts !== taken) {
    setTaken(picked.parts);
    setItems([
      ...items,
      ...picked.parts.map(({ selection: { id: key, title }, image, place }) => ({
        key,
        title,
        image,
        selection: null,
        place,
      })),
    ]);
  }

  const upload = ({ selection, image }: Capture) =>
    uploadFile(image)
      .then(({ id: snapshot }) =>
        setItems((current) =>
          current.map((item) =>
            item.key === selection.id ? { ...item, selection: { ...selection, snapshot } } : item,
          ),
        ),
      )
      .catch((error: unknown) => {
        setItems((current) => current.filter((item) => item.key !== selection.id));
        toast({
          variant: 'destructive',
          title: t('select.failed', 'Could not select that part of the page'),
          description: uploadErrorMessage(error),
        });
      });

  const welcomeBack = useEffectEvent((parts: Capture[]) => {
    store.set(pickedState, null);

    for (const part of parts) void upload(part);
    textarea.current?.focus();
  });

  useEffect(() => {
    if (taken) welcomeBack(taken);
  }, [taken]);

  return {
    start: () => startPicking(owner, limit - items.length),
    items,
    full: items.length >= limit,
    capturing: items.some((item) => item.selection === null),
    selections: items.flatMap((item) => (item.selection ? [item.selection] : [])),
    remove: (key: string) => setItems((current) => current.filter((item) => item.key !== key)),
    clear: () => setItems([]),
  };
};

export type PagePicker = ReturnType<typeof usePagePicker>;
