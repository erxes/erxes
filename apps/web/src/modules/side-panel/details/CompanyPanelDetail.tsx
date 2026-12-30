import type { Company, CompanyWithValues } from '@erxes/core-contract';
import {
  IconBriefcase,
  IconBuildingFactory,
  IconHash,
  IconId,
  IconUsers,
  IconWorld,
} from '@tabler/icons-react';
import { NumberField, useFormat, PanelField, PanelSection, usePanelExpanded } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useCompanyEdit, useCompanyValuesSave } from '~/modules/contacts/companies/useCompanies';
import { LeadPanelSection } from '~/modules/leads/LeadPanelSection';
import { PluginRecordSections } from '~/modules/plugins/PluginRecordSections';
import {
  ContactChannelsSection,
  ContactDataFields,
  ContactOwnerField,
  ContactTextField,
  useEmptyText,
} from './ContactDetailFields';
import { ContactDescriptionField } from './ContactPanelDescription';
import { ContactPanelRelationField } from './ContactPanelRelationField';
import { ContactPanelTags } from './ContactPanelTags';

const SCOPE = 'side-panel-company';

type TTextCode = 'code' | 'registrationNumber' | 'website' | 'businessType' | 'industry';

const TEXT_FIELD_ICONS: Record<TTextCode, typeof IconHash> = {
  code: IconHash,
  registrationNumber: IconId,
  website: IconWorld,
  businessType: IconBriefcase,
  industry: IconBuildingFactory,
};

/** One text field of the company, with its label, saved without touching the others. */
const CompanyTextRow = ({
  company,
  code,
  label,
}: {
  company: Company;
  code: TTextCode;
  label: string;
}) => {
  const edit = useCompanyEdit();

  return (
    <PanelField icon={TEXT_FIELD_ICONS[code]} label={label} empty={!company[code]}>
      <ContactTextField
        scope={`${SCOPE}.${code}`}
        value={company[code] || ''}
        onSave={(next) => edit.mutate({ id: company.id, [code]: next })}
      />
    </PanelField>
  );
};

/** Business type, industries and size. */
const CompanyBusinessSection = ({ company }: { company: Company }) => {
  const { t } = useTranslation('contact', { keyPrefix: 'company' });
  const fmt = useFormat();
  const empty = useEmptyText();
  const { t: sectionT } = useTranslation('common', { keyPrefix: 'side-panel' });
  const edit = useCompanyEdit();
  const noSize = company.size == null;

  return (
    <PanelSection title={sectionT('business', 'Business')}>
      <CompanyTextRow
        company={company}
        code="businessType"
        label={t('field.businessType', 'Business type')}
      />
      <CompanyTextRow company={company} code="industry" label={t('field.industry', 'Industries')} />
      <PanelField icon={IconUsers} label={t('field.size', 'Size')} empty={noSize}>
        <NumberField
          scope={`${SCOPE}.size`}
          value={company.size ?? 0}
          formatValue={(value) => (noSize ? empty : fmt.number(value))}
          variant="field"
          empty={noSize}
          onSave={(size) => {
            if (size !== company.size) edit.mutate({ id: company.id, size });
          }}
        />
      </PanelField>
    </PanelSection>
  );
};

/** Owner, tags, codes, website and description. */
const CompanyGeneralSection = ({ company }: { company: Company }) => {
  const expanded = usePanelExpanded();
  const { t } = useTranslation('contact', { keyPrefix: 'company' });
  const { t: sectionT } = useTranslation('common', { keyPrefix: 'side-panel' });
  const edit = useCompanyEdit();

  return (
    <PanelSection title={sectionT('general', 'General')}>
      <ContactOwnerField
        label={t('owner', 'Owner')}
        scope={`${SCOPE}.owner`}
        ownerId={company.ownerId}
        onChange={(ownerId) => edit.mutate({ id: company.id, ownerId })}
      />
      <ContactPanelTags contentType="core:company" contentId={company.id} tagIds={company.tagIds} />
      <CompanyTextRow
        company={company}
        code="registrationNumber"
        label={t('field.registrationNumber', 'Register number')}
      />
      <CompanyTextRow company={company} code="website" label={t('field.website', 'Website')} />
      <CompanyTextRow company={company} code="code" label={t('field.code', 'Code')} />
      {!expanded && (
        <ContactDescriptionField
          contentType="core:company"
          contentId={company.id}
          value={company.description || ''}
        />
      )}
    </PanelSection>
  );
};

/** The company's fields as record table cells: click a value to edit it. */
export const CompanyPanelDetail = ({ company }: { company: CompanyWithValues }) => {
  const { t } = useTranslation('contact', { keyPrefix: 'company' });
  const { t: sectionT } = useTranslation('common', { keyPrefix: 'side-panel' });
  const edit = useCompanyEdit();
  const saveValues = useCompanyValuesSave(company.id);

  return (
    <>
      <ContactChannelsSection
        title={sectionT('contact', 'Contact')}
        labels={{ emails: t('emails', 'Emails'), phones: t('phones', 'Phones') }}
        scope={SCOPE}
        contact={company}
        onSave={(value) => edit.mutate({ id: company.id, ...value })}
      />
      <CompanyGeneralSection company={company} />
      <LeadPanelSection record={company} />
      <ContactPanelRelationField contentType="core:company" contentId={company.id} />
      <CompanyBusinessSection company={company} />
      <ContactDataFields recordType="core.company" values={company.values} save={saveValues} />
      <PluginRecordSections contentType="core:company" contentId={company.id} />
    </>
  );
};
