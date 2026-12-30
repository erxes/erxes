import { memberQueries } from '@erxes/core-contract/client';
import { isDefinedError } from '@orpc/client';
import { IconAlignLeft, IconTag } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Input,
  MemberLink,
  PanelField,
  PanelFormLayout,
  PanelFormRow,
  PanelSection,
  Skeleton,
  Spinner,
  Textarea,
  TextField,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { useUpdateItem } from './useItems.ts';

const textOf = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

/**
 * A new item in core's side panel, under its "New item" header. Nothing saves until Save, which
 * puts the item in its place; ITEM_NAME_TAKEN shows under the name.
 */
export const ItemNew = ({ onCreated, onCancel }: TRecordDraftProps) => {
  const { t } = useTranslation('__id__');
  const queryClient = useQueryClient();

  const { mutate, error, isPending } = useMutation(
    orpc.items.create.mutationOptions({
      onSuccess: (item) => {
        void queryClient.invalidateQueries({ queryKey: orpc.items.key() });
        onCreated(item.id);
      },
    }),
  );

  const takenName =
    isDefinedError(error) && error.code === 'ITEM_NAME_TAKEN' ? error.data.name : null;

  const save = (form: FormData) =>
    mutate({ name: textOf(form.get('name')), description: textOf(form.get('description')) });

  return (
    <form action={save} className="flex min-h-0 flex-1 flex-col">
      <PanelFormLayout
        onCancel={onCancel}
        saving={isPending}
        saveLabel={t('create', 'Create item')}
      >
        <PanelFormRow
          label={t('name', 'Name')}
          required
          error={
            takenName === null
              ? undefined
              : t('name-taken', 'Another item is already called {{name}}.', { name: takenName })
          }
        >
          <Input name="name" required />
        </PanelFormRow>
        <PanelFormRow label={t('description', 'Description')}>
          <Textarea name="description" />
        </PanelFormRow>
        {error && !isDefinedError(error) && (
          <p role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        )}
      </PanelFormLayout>
    </form>
  );
};

/** The item the panel shows; its slots share this one query. */
const useItem = (contentId: string) =>
  useQuery(orpc.items.get.queryOptions({ input: { id: contentId } }));

/** The record's heading: the item's name. */
export const ItemTitle = ({ contentId }: TRecordSlotProps) => {
  const item = useItem(contentId);

  if (item.isPending) return <Skeleton className="h-5 w-40" />;

  return item.data?.name ?? item.error?.message;
};

/** The line under the name: who added the item, whose name opens their card, and when. */
export const ItemSubtitle = ({ contentId }: TRecordSlotProps) => {
  const item = useItem(contentId).data;
  const format = useFormat();

  if (!item) return null;

  return (
    <>
      <MemberLink memberId={item.createdBy} members={memberQueries} />
      <span className="text-muted-foreground">{format.dateTime(item.updatedAt)}</span>
    </>
  );
};

/** The Detail tab: the item's fields, each changed in place. An empty one waits behind a line. */
export const ItemDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('__id__');
  const item = useItem(contentId);
  const update = useUpdateItem();

  if (item.isPending) return <Spinner area="lg" />;

  if (item.isError) {
    return (
      <p role="alert" className="p-4 text-sm text-destructive">
        {item.error.message}
      </p>
    );
  }

  const { id, name, description } = item.data;

  return (
    <PanelSection title={t('item', 'Item')}>
      <PanelField icon={IconTag} label={t('name', 'Name')}>
        <TextField
          variant="field"
          value={name}
          onSave={(next) => update.mutate({ id, name: next })}
        />
      </PanelField>
      <PanelField
        icon={IconAlignLeft}
        label={t('description', 'Description')}
        empty={!description}
      >
        <TextField
          variant="field"
          value={description}
          placeholder={t('empty', 'Empty')}
          onSave={(next) => update.mutate({ id, name, description: next })}
        />
      </PanelField>
    </PanelSection>
  );
};
