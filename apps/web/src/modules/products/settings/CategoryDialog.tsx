import type { ProductCategory } from '@erxes/core-contract';
import { Button, Dialog, Input, Label, Spinner, useToast } from 'erxes-ui';
import { type SubmitEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError, messageOf } from '@erxes/core-contract/client';
import { CategoryPicker } from '../categories/CategoryPicker';
import { categoryWithDescendants } from '../categories/categoryTree';
import { useCategoryMutations, useProductCategories } from '../categories/useProductCategories';

/** What the dialog does: add one (under `parentId`), or change `category`. */
export type CategoryDialogTarget =
  | { mode: 'add'; parentId: string | null }
  | { mode: 'edit'; category: ProductCategory };

interface CategoryValues {
  name: string;
  /** Null when the category has none. */
  code: string | null;
  parentId: string | null;
}

type CategoryErrors = Partial<Record<'name' | 'code' | 'parent', string>>;

/** Adds or changes a category; a taken code or name, or a bad parent, shows under its field. */
const useCategorySave = (editing: ProductCategory | null, onDone: () => void) => {
  const { t } = useTranslation('product');
  const { toast } = useToast();
  const { create, update } = useCategoryMutations();
  const [errors, setErrors] = useState<CategoryErrors>({});

  const onError = (error: Error) => {
    if (isApiError(error, 'TAKEN') && error.data.field === 'name') {
      setErrors({
        name: t(
          'errors.category-name-exists',
          'A category without a code has this name here. Give it a code.',
        ),
      });
    } else if (isApiError(error, 'TAKEN')) {
      setErrors({ code: t('errors.category-code-exists', 'Another category has this code.') });
    } else if (isApiError(error, 'INVALID_CATEGORY')) {
      setErrors({
        parent: t(
          'errors.invalid-parent',
          'Pick another parent: this one is gone or under this category.',
        ),
      });
    } else {
      toast({
        variant: 'destructive',
        title: t('category.save-failed', 'Could not save the category'),
        description: messageOf(error),
      });
    }
  };

  const save = (values: CategoryValues) => {
    if (!values.name) {
      setErrors({ name: t('form.name-required', 'Enter a name') });

      return;
    }

    setErrors({});

    if (editing) {
      update.mutate({ id: editing.id, ...values }, { onSuccess: onDone, onError });
    } else {
      create.mutate(values, { onSuccess: onDone, onError });
    }
  };

  return { save, errors, saving: create.isPending || update.isPending };
};

/** A labelled text input with its error under it. */
const TextField = ({
  id,
  label,
  value,
  onChange,
  error,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
}) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>
      {label}
      {required && (
        <span aria-hidden="true" className="text-destructive-text">
          {' *'}
        </span>
      )}
    </Label>
    <Input
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-required={required}
      aria-invalid={!!error}
      aria-describedby={error ? `${id}-error` : undefined}
    />
    {error && (
      <p id={`${id}-error`} className="text-sm text-destructive-text">
        {error}
      </p>
    )}
  </div>
);

const CategoryForm = ({ target, onDone }: { target: CategoryDialogTarget; onDone: () => void }) => {
  const { t } = useTranslation('product');
  const id = useId();
  const { categories } = useProductCategories();
  const editing = target.mode === 'edit' ? target.category : null;
  const [name, setName] = useState(editing?.name ?? '');
  const [code, setCode] = useState(editing?.code ?? '');

  const [parentId, setParentId] = useState(
    target.mode === 'edit' ? target.category.parentId : target.parentId,
  );

  const { save, errors, saving } = useCategorySave(editing, onDone);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    save({ name: name.trim(), code: code.trim() || null, parentId });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <TextField
        id={`${id}-code`}
        label={t('fields.code', 'Code')}
        value={code}
        onChange={setCode}
        error={errors.code}
      />
      <TextField
        id={`${id}-name`}
        label={t('fields.name', 'Name')}
        value={name}
        onChange={setName}
        error={errors.name}
        required
      />
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-parent`}>{t('category.parent', 'Under')}</Label>
        <CategoryPicker
          id={`${id}-parent`}
          value={parentId}
          onChange={setParentId}
          noneLabel={t('category.top-level', 'Top level')}
          exclude={editing ? categoryWithDescendants(categories, editing.id) : undefined}
        />
        {errors.parent && (
          <p role="alert" className="text-sm text-destructive-text">
            {errors.parent}
          </p>
        )}
      </div>
      <Dialog.Footer>
        <Button type="button" variant="outline" onClick={onDone} disabled={saving}>
          {t('actions.cancel', 'Cancel')}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Spinner size="sm" />}
          {editing ? t('actions.save', 'Save') : t('category.add', 'Add category')}
        </Button>
      </Dialog.Footer>
    </form>
  );
};

/** Adds a category, or changes its code, name and parent. */
export const CategoryDialog = ({
  target,
  onClose,
}: {
  target: CategoryDialogTarget | null;
  onClose: () => void;
}) => {
  const { t } = useTranslation('product');

  const title =
    target?.mode === 'edit'
      ? t('category.edit', 'Edit category')
      : t('category.add', 'Add category');

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content>
        <Dialog.HeaderCombined
          title={title}
          description={t(
            'category.dialog-description',
            'Categories group products and can sit under one another.',
          )}
        />
        {target && <CategoryForm target={target} onDone={onClose} />}
      </Dialog.Content>
    </Dialog>
  );
};
