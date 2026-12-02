import type { FieldContentType } from '@erxes/core-contract';
import { IconPlus, IconTags } from '@tabler/icons-react';
import {
  Empty,
  Button,
  Form,
  Input,
  PageContainer,
  PageHeader,
  PageSubHeader,
  RecordTable,
  AppBreadcrumb,
} from 'erxes-ui';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormSheet } from '~/components/FormSheet';
import { messageOf } from '@erxes/core-contract/client';
import { useCan } from '~/modules/auth/session';
import { paths } from '~/lib/paths';
import { TAG_COLORS, useTagCreate, useTags } from '~/modules/tags/useTags';
import { ContentTypeSwitch, useContentTypeParam } from '../ContentTypeSwitch';
import { ColorSwatches, tagColumns } from './tagColumns';

const AddTag = ({ type, count }: { type: FieldContentType; count: number }) => {
  const { t } = useTranslation('workspace', { keyPrefix: 'tags' });
  const [open, setOpen] = useState(false);

  const form = useForm<{ name: string; colorCode: string }>({
    defaultValues: { name: '', colorCode: TAG_COLORS[0] },
  });

  const create = useTagCreate({ onTaken: (message) => form.setError('name', { message }) });

  const submit = form.handleSubmit(({ name, colorCode }) => {
    if (!name.trim()) {
      form.setError('name', { message: t('tag-name-required', 'Enter a name') });

      return;
    }

    create.mutate({ type, name: name.trim(), colorCode }, { onSuccess: () => setOpen(false) });
  });

  return (
    <>
      <Button
        onClick={() => {
          form.reset({ name: '', colorCode: TAG_COLORS[count % TAG_COLORS.length] });
          setOpen(true);
        }}
      >
        <IconPlus />
        {t('add-tag', 'Add tag')}
      </Button>
      <FormSheet
        open={open}
        onOpenChange={setOpen}
        title={
          {
            customer: t('add-customer-tag', 'Add customer tag'),
            company: t('add-company-tag', 'Add company tag'),
            product: t('add-product-tag', 'Add product tag'),
          }[type]
        }
        submitLabel={t('create', 'Create tag')}
        submitting={create.isPending}
        onSubmit={(event) => void submit(event)}
      >
        <Form {...form}>
          <Form.Field
            control={form.control}
            name="name"
            render={({ field }) => (
              <Form.Item>
                <Form.Label required>{t('name', 'Name')}</Form.Label>
                <Form.Control>
                  <Input
                    {...field}
                    placeholder={t('name-placeholder', 'Such as VIP or Wholesale')}
                  />
                </Form.Control>
                <Form.Message />
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="colorCode"
            render={({ field }) => (
              <Form.Item>
                <Form.Label>{t('color', 'Color')}</Form.Label>
                <ColorSwatches value={field.value} onChange={field.onChange} />
              </Form.Item>
            )}
          />
        </Form>
      </FormSheet>
    </>
  );
};

/** Settings › Tags: one record type's tags, from `type` or else the `?type=` switch. */
export const TagsSettingsPage = ({ type: fixedType }: { type?: FieldContentType }) => {
  const { t } = useTranslation('workspace', { keyPrefix: 'tags' });
  const [paramType] = useContentTypeParam();
  const type = fixedType ?? paramType;
  const { tags, loading, error } = useTags(type);
  const manager = useCan()('tags.delete');

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('_', 'Tags'),
                to: fixedType === 'product' ? paths.products.tags : paths.contacts.tags,
                icon: IconTags,
              },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <AddTag type={type} count={tags.length} />
        </PageHeader.End>
      </PageHeader>
      <PageSubHeader className="items-center">
        {!fixedType && <ContentTypeSwitch />}
        <span className="text-sm font-medium text-muted-foreground">
          {t('count', '{{count}} tags', { count: tags.length })}
        </span>
      </PageSubHeader>
      <RecordTable.Provider
        key={`${type}-${manager}`}
        columns={tagColumns(manager)}
        data={tags}
        className="m-3"
        tableId={`core_tags_${type}`}
      >
        <RecordTable.CursorProvider
          dataLength={tags.length}
          hasNextPage={false}
          hasPreviousPage={false}
        >
          <RecordTable>
            <RecordTable.Header />
            <RecordTable.Body>
              {loading ? <RecordTable.RowSkeleton rows={8} /> : <RecordTable.RowList />}
            </RecordTable.Body>
          </RecordTable>
          {error ? (
            <p className="py-10 text-center text-sm text-destructive-text">{messageOf(error)}</p>
          ) : (
            !loading &&
            !tags.length && (
              <Empty>
                <Empty.Description>{t('no-tags-yet', 'No tags yet')}</Empty.Description>
              </Empty>
            )
          )}
        </RecordTable.CursorProvider>
      </RecordTable.Provider>
    </PageContainer>
  );
};
