import type { StockLocation } from '@erxes/core-contract';
import { isApiError, messageOf, orpc, unitQueries } from '@erxes/core-contract/client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  Form,
  Input,
  SelectBranches,
  SelectDepartments,
  Spinner,
  useToast,
} from 'erxes-ui';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { type StockT, useStockT } from './i18n';
import { usePlaceName } from './useStock';

/** What the dialog does: add a location, or change `location`. */
export type LocationDialogTarget = { mode: 'add' } | { mode: 'edit'; location: StockLocation };

const locationSchema = (t: StockT) =>
  z.object({
    name: z.string().trim().min(1, t('locations.name-required')).max(100),
    code: z.string().trim().max(100),
    branchId: z.string().nullable(),
    departmentId: z.string().nullable(),
  });

type TLocationForm = z.infer<ReturnType<typeof locationSchema>>;

/** One picked id, or null for none. */
const single = (value: string | string[] | undefined) => (typeof value === 'string' ? value : null);

/**
 * Saves the location. A taken name or code, or a branch or department that is gone, shows under
 * its field; anything else in a toast.
 */
const useLocationSave = (
  form: UseFormReturn<TLocationForm>,
  editing: StockLocation | null,
  onDone: () => void,
) => {
  const t = useStockT();
  const { toast } = useToast();
  const client = useQueryClient();

  const onSuccess = () => {
    void client.invalidateQueries({ queryKey: orpc.stockLocations.key() });
    onDone();
  };

  const create = useMutation(orpc.stockLocations.create.mutationOptions({ onSuccess }));
  const update = useMutation(orpc.stockLocations.update.mutationOptions({ onSuccess }));

  const onError = (error: Error) => {
    if (isApiError(error, 'TAKEN')) {
      if (error.data.field === 'code') {
        form.setError('code', { message: t('locations.code-taken') });
      } else {
        form.setError('name', { message: t('locations.name-taken') });
      }

      return;
    }

    if (isApiError(error, 'INVALID_STOCK_PLACE')) {
      const field = error.data.field === 'departmentId' ? 'departmentId' : 'branchId';

      form.setError(field, { message: t('locations.invalid-place') });

      return;
    }

    toast({
      variant: 'destructive',
      title: t('locations.save-failed'),
      description: messageOf(error),
    });
  };

  const save = ({ name, code, branchId, departmentId }: TLocationForm) => {
    if (editing) {
      update.mutate({ id: editing.id, name, code: code || null }, { onError });
    } else {
      create.mutate({ name, code: code || null, branchId, departmentId }, { onError });
    }
  };

  return { save, saving: create.isPending || update.isPending };
};

/** The branch and department pickers of a new location. */
const PlaceFields = ({ form }: { form: UseFormReturn<TLocationForm> }) => {
  const t = useStockT();

  return (
    <div className="grid grid-cols-2 gap-3">
      <Form.Field
        control={form.control}
        name="branchId"
        render={({ field }) => (
          <Form.Item>
            <Form.Label>{t('locations.branch')}</Form.Label>
            <SelectBranches.FormItem
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(single(value))}
            />
            <Form.Message />
          </Form.Item>
        )}
      />
      <Form.Field
        control={form.control}
        name="departmentId"
        render={({ field }) => (
          <Form.Item>
            <Form.Label>{t('locations.department')}</Form.Label>
            <SelectDepartments.FormItem
              units={unitQueries}
              value={field.value}
              onValueChange={(value) => field.onChange(single(value))}
            />
            <Form.Message />
          </Form.Item>
        )}
      />
    </div>
  );
};

const LocationForm = ({
  editing,
  onDone,
}: {
  editing: StockLocation | null;
  onDone: () => void;
}) => {
  const t = useStockT();
  const placeName = usePlaceName();

  const form = useForm<TLocationForm>({
    resolver: zodResolver(locationSchema(t)),
    defaultValues: {
      name: editing?.name ?? '',
      code: editing?.code ?? '',
      branchId: editing?.branchId ?? null,
      departmentId: editing?.departmentId ?? null,
    },
  });

  const { save, saving } = useLocationSave(form, editing, onDone);

  return (
    <Form {...form}>
      <form
        onSubmit={(event) => void form.handleSubmit(save)(event)}
        className="flex flex-col gap-4"
        noValidate
      >
        <Form.Field
          control={form.control}
          name="name"
          render={({ field }) => (
            <Form.Item>
              <Form.Label required>{t('locations.name')}</Form.Label>
              <Form.Control>
                <Input {...field} placeholder="A3" />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
        <Form.Field
          control={form.control}
          name="code"
          render={({ field }) => (
            <Form.Item>
              <Form.Label>{t('locations.code')}</Form.Label>
              <Form.Control>
                <Input {...field} />
              </Form.Control>
              <Form.Message />
            </Form.Item>
          )}
        />
        {editing ? (
          <p className="text-sm text-muted-foreground">
            {placeName(editing)}. {t('locations.place-fixed')}
          </p>
        ) : (
          <PlaceFields form={form} />
        )}
        <Dialog.Footer>
          <Button type="button" variant="outline" onClick={onDone} disabled={saving}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Spinner size="sm" />}
            {editing ? t('save') : t('locations.add')}
          </Button>
        </Dialog.Footer>
      </form>
    </Form>
  );
};

/** Adds a stock location in a place, or changes a location's name and code. */
export const StockLocationDialog = ({
  target,
  onClose,
}: {
  target: LocationDialogTarget | null;
  onClose: () => void;
}) => {
  const t = useStockT();
  const editing = target?.mode === 'edit' ? target.location : null;

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content>
        <Dialog.HeaderCombined
          title={editing ? t('locations.edit') : t('locations.add')}
          description={t('locations.dialog-description')}
        />
        {target && <LocationForm key={editing?.id ?? 'new'} editing={editing} onDone={onClose} />}
      </Dialog.Content>
    </Dialog>
  );
};
