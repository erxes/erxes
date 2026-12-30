import type { Customer, CustomerWithValues } from '@erxes/core-contract';
import {
  IconBriefcase,
  IconBuildingSkyscraper,
  IconCalendar,
  IconGenderBigender,
  IconHash,
} from '@tabler/icons-react';
import {
  DateField,
  PopoverScoped,
  RecordTableInlineCell,
  SexField,
  PanelField,
  PanelFieldTrigger,
  PanelSection,
  usePanelExpanded,
  useSexLabels,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CustomerAccountsSection } from '~/modules/contacts/customers/CustomerAccountsSection';
import { sexCodeOf } from '~/modules/contacts/customers/sexCode';
import { useCustomerEdit, useCustomerValuesSave } from '~/modules/contacts/customers/useCustomers';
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

const SCOPE = 'side-panel-customer';

type TTextCode = 'code' | 'position' | 'department';

const TEXT_FIELD_ICONS: Record<TTextCode, typeof IconHash> = {
  code: IconHash,
  position: IconBriefcase,
  department: IconBuildingSkyscraper,
};

/** One text field of the customer, with its label, saved without touching the others. */
const CustomerTextRow = ({
  customer,
  code,
  label,
}: {
  customer: Customer;
  code: TTextCode;
  label: string;
}) => {
  const edit = useCustomerEdit();

  return (
    <PanelField icon={TEXT_FIELD_ICONS[code]} label={label} empty={!customer[code]}>
      <ContactTextField
        scope={`${SCOPE}.${code}`}
        value={customer[code] || ''}
        onSave={(next) => edit.mutate({ id: customer.id, [code]: next })}
      />
    </PanelField>
  );
};

/** Edits the customer pronoun and closes its picker after selection. */
const CustomerSexField = ({ customer }: { customer: Customer }) => {
  const edit = useCustomerEdit();
  const empty = useEmptyText();
  const [open, setOpen] = useState(false);
  const value = sexCodeOf(customer);
  const labels = useSexLabels();

  return (
    <PopoverScoped scope={`${SCOPE}.sex`} open={open} onOpenChange={setOpen}>
      <PanelFieldTrigger>
        {customer.sex === null ? (
          <span className="text-muted-foreground">{empty}</span>
        ) : (
          labels[value]
        )}
      </PanelFieldTrigger>
      <RecordTableInlineCell.Content>
        <SexField
          value={value}
          onValueChange={(sex) => {
            if (sex !== customer.sex) edit.mutate({ id: customer.id, sex });
            setOpen(false);
          }}
        />
      </RecordTableInlineCell.Content>
    </PopoverScoped>
  );
};

/** The birth date, saved as soon as a day is picked or typed. */
const CustomerBirthDateField = ({ customer }: { customer: Customer }) => {
  const edit = useCustomerEdit();

  return (
    <DateField
      scope={`${SCOPE}.birth-date`}
      value={customer.birthDate}
      placeholder="YYYY/MM/DD"
      variant="field"
      onSave={(birthDate) => edit.mutate({ id: customer.id, birthDate })}
    />
  );
};

/** Position, department, birth date and sex. */
const CustomerPersonalSection = ({ customer }: { customer: Customer }) => {
  const { t } = useTranslation('contact', { keyPrefix: 'customer' });
  const { t: sectionT } = useTranslation('common', { keyPrefix: 'side-panel' });
  const { t: addT } = useTranslation('contact', { keyPrefix: 'customer.add' });

  return (
    <PanelSection title={sectionT('personal', 'Personal')}>
      <CustomerTextRow customer={customer} code="position" label={t('position', 'Position')} />
      <CustomerTextRow
        customer={customer}
        code="department"
        label={t('department', 'Department')}
      />
      <PanelField
        icon={IconCalendar}
        label={addT('birth-date', 'Birth date')}
        empty={!customer.birthDate}
      >
        <CustomerBirthDateField customer={customer} />
      </PanelField>
      <PanelField icon={IconGenderBigender} label={t('sex', 'Sex')} empty={customer.sex === null}>
        <CustomerSexField customer={customer} />
      </PanelField>
    </PanelSection>
  );
};

/** The customer's fields as record table cells: click a value to edit it. */
export const CustomerPanelDetail = ({ customer }: { customer: CustomerWithValues }) => {
  const expanded = usePanelExpanded();
  const { t } = useTranslation('contact', { keyPrefix: 'customer' });
  const { t: sectionT } = useTranslation('common', { keyPrefix: 'side-panel' });
  const { t: addT } = useTranslation('contact', { keyPrefix: 'customer.add' });
  const edit = useCustomerEdit();
  const saveValues = useCustomerValuesSave(customer.id);

  return (
    <>
      <ContactChannelsSection
        title={sectionT('contact', 'Contact')}
        labels={{ emails: t('emails', 'Emails'), phones: t('phones', 'Phones') }}
        scope={SCOPE}
        contact={customer}
        onSave={(value) => edit.mutate({ id: customer.id, ...value })}
      />
      <PanelSection title={sectionT('general', 'General')}>
        <ContactOwnerField
          label={t('owner', 'Owner')}
          scope={`${SCOPE}.owner`}
          ownerId={customer.ownerId}
          onChange={(ownerId) => edit.mutate({ id: customer.id, ownerId })}
        />
        <ContactPanelTags
          contentType="core:customer"
          contentId={customer.id}
          tagIds={customer.tagIds}
        />
        <CustomerTextRow customer={customer} code="code" label={addT('code', 'Code')} />
        {!expanded && (
          <ContactDescriptionField
            contentType="core:customer"
            contentId={customer.id}
            value={customer.description || ''}
          />
        )}
      </PanelSection>
      <LeadPanelSection record={customer} />
      <ContactPanelRelationField contentType="core:customer" contentId={customer.id} />
      <CustomerPersonalSection customer={customer} />
      <ContactDataFields recordType="core.customer" values={customer.values} save={saveValues} />
      <CustomerAccountsSection customerId={customer.id} />
      <PluginRecordSections contentType="core:customer" contentId={customer.id} />
    </>
  );
};
