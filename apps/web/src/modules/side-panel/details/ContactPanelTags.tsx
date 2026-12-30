import { IconTags } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useCompaniesTag } from '~/modules/contacts/companies/useCompanies';
import { tagChange } from '~/modules/contacts/components/MergeButton';
import { useCustomersTag } from '~/modules/contacts/customers/useCustomers';
import { TagsSelect } from '~/modules/tags/TagsSelect';
import { PanelField } from 'erxes-ui';

/** The contact's tags, with the picker in view while it has none yet. */
export const ContactPanelTags = ({
  contentType,
  contentId,
  tagIds,
}: {
  contentType: 'core:customer' | 'core:company';
  contentId: string;
  tagIds: string[];
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  // Through the tag endpoint, as the list's command bar does, so the timeline says what was added
  // or removed instead of "updated" with a tag diff.
  const customerTag = useCustomersTag();
  const companyTag = useCompaniesTag();
  const kind = contentType === 'core:customer' ? 'customer' : 'company';

  return (
    <PanelField icon={IconTags} label={t('tags', 'Tags')}>
      <TagsSelect.InlineCell
        type={kind}
        scope={`side-panel-${kind}.tags`}
        value={tagIds}
        onValueChange={(nextTagIds) =>
          (kind === 'customer' ? customerTag : companyTag).mutate({
            ids: [contentId],
            ...tagChange(tagIds, nextTagIds),
          })
        }
        maxVisible={3}
        variant="field"
        placeholder={<span className="text-muted-foreground">{t('add-tags', 'Add tags')}</span>}
      />
    </PanelField>
  );
};
