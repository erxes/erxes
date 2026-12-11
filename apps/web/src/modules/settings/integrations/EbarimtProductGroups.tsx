import type { EbarimtProductGroup, EbarimtProductGroupRow } from '@erxes/core-contract';
import { orpc, productQueries } from '@erxes/core-contract/client';
import { IconArrowRight, IconPencil } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Input, Label, SelectProduct, Spinner, Switch } from 'erxes-ui';
import { type ReactElement, type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RemoveButton } from './EbarimtListTab';
import { pickedId } from './pickedIds';
import { useIntegrationsSaved } from './useIntegrationsSaved';

export const KEY_PREFIX = 'integrations.ebarimt.product-groups';

type Draft = Pick<EbarimtProductGroup, 'mainProductId' | 'subProductId' | 'isActive'> & {
  sortOrder: string;
};

const draftOf = (group: EbarimtProductGroup | null): Draft => ({
  mainProductId: group?.mainProductId ?? '',
  subProductId: group?.subProductId ?? '',
  sortOrder: String(group?.sortOrder ?? 0),
  isActive: group?.isActive ?? true,
});

const inputOf = (draft: Draft) => ({
  ...draft,
  sortOrder: Math.max(0, Math.trunc(Number(draft.sortOrder) || 0)),
});

const useGroupsSaved = (failed: string, onSaved?: () => void) =>
  useIntegrationsSaved(failed, onSaved, orpc.ebarimt.productGroups.key());

/** The group's products, its order and whether it applies. */
const GroupFields = ({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const id = useId();

  const product = (key: 'mainProductId' | 'subProductId', label: string) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <SelectProduct.Field
        products={productQueries}
        value={draft[key] || null}
        onValueChange={(value) => onChange({ ...draft, [key]: pickedId(value) ?? '' })}
      />
    </div>
  );

  return (
    <div className="space-y-4">
      {product('mainProductId', t('main', 'Main product'))}
      {product('subProductId', t('sub', 'Sub product'))}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-order`}>{t('order', 'Order')}</Label>
          <Input
            id={`${id}-order`}
            inputMode="numeric"
            value={draft.sortOrder}
            onChange={(event) => onChange({ ...draft, sortOrder: event.target.value })}
          />
        </div>
        <span className="flex items-center gap-2 self-end pb-2 text-sm">
          <Switch
            id={`${id}-active`}
            checked={draft.isActive}
            onCheckedChange={(isActive) => onChange({ ...draft, isActive })}
          />
          <Label htmlFor={`${id}-active`} variant="plain">
            {t('active', 'Active')}
          </Label>
        </span>
      </div>
    </div>
  );
};

/** Adds a group, or changes `group`; `button` opens it. */
export const GroupDialog = ({
  group,
  button,
  children,
}: {
  group: EbarimtProductGroup | null;
  button: ReactElement;
  children?: ReactNode;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => draftOf(group));
  const saved = useGroupsSaved(t('save-failed', 'Could not save the group'), () => setOpen(false));
  const create = useMutation(orpc.ebarimt.createProductGroup.mutationOptions(saved));
  const update = useMutation(orpc.ebarimt.updateProductGroup.mutationOptions(saved));
  const pending = create.isPending || update.isPending;

  const ready =
    draft.mainProductId && draft.subProductId && draft.mainProductId !== draft.subProductId;

  const change = (next: boolean) => {
    if (next) setDraft(draftOf(group));
    setOpen(next);
  };

  const submit = () => {
    const input = inputOf(draft);

    if (group) update.mutate({ id: group.id, group: input });
    else create.mutate(input);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <Dialog.Trigger render={button}>{children}</Dialog.Trigger>
      <Dialog.Content>
        <Dialog.HeaderCombined
          title={group ? t('edit', 'Edit product group') : t('new', 'New product group')}
          description={t(
            'dialog-description',
            'Sold together, the main product and its sub product go on the receipt as one line.',
          )}
        />
        <GroupFields draft={draft} onChange={setDraft} />
        <Dialog.Footer>
          <Button variant="outline" onClick={() => change(false)} disabled={pending}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button disabled={pending || !ready} onClick={submit}>
            {pending && <Spinner size="sm" />}
            {t('save', 'Save group')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
};

/** A product as people know it: its code, muted, then its name. */
const ProductLabel = ({ product }: { product: EbarimtProductGroupRow['main'] }) => (
  <span className="min-w-0 truncate">
    {product.code && <span className="mr-1.5 text-muted-foreground">{product.code}</span>}
    {product.name}
  </span>
);

export const GroupRow = ({ group }: { group: EbarimtProductGroupRow }) => {
  const { t } = useTranslation('settings', { keyPrefix: KEY_PREFIX });
  const id = useId();
  const saved = useGroupsSaved(t('save-failed', 'Could not save the group'));
  const update = useMutation(orpc.ebarimt.updateProductGroup.mutationOptions(saved));
  const remove = useMutation(orpc.ebarimt.removeProductGroup.mutationOptions(saved));
  const { mainProductId, subProductId, sortOrder } = group;

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="w-8 shrink-0 text-xs text-muted-foreground tabular-nums">{sortOrder}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        <ProductLabel product={group.main} />
        <IconArrowRight className="size-4 shrink-0 text-muted-foreground" />
        <ProductLabel product={group.sub} />
      </span>
      <span className="flex items-center gap-2 text-sm">
        <Switch
          id={id}
          checked={group.isActive}
          disabled={update.isPending}
          onCheckedChange={(isActive) =>
            update.mutate({
              id: group.id,
              group: { mainProductId, subProductId, sortOrder, isActive },
            })
          }
        />
        <Label htmlFor={id} variant="plain">
          {t('active', 'Active')}
        </Label>
      </span>
      <GroupDialog
        group={group}
        button={<Button size="icon" variant="ghost" aria-label={t('edit', 'Edit product group')} />}
      >
        <IconPencil />
      </GroupDialog>
      <RemoveButton
        label={t('remove', 'Remove group')}
        confirmMessage={t('remove-confirm', 'Remove this group?')}
        pending={remove.isPending}
        onRemove={() => remove.mutate({ id: group.id })}
      />
    </li>
  );
};
