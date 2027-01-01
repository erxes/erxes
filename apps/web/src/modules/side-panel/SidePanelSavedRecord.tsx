import type { Company, Customer } from '@erxes/core-contract';
import { IconAlignLeft, IconBuilding, IconHistory, IconUser } from '@tabler/icons-react';
import { companyTitle, customerTitle, usePanelExpanded } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AvatarEditor } from '~/components/AvatarEditor';
import { ActivityTimeline } from '~/modules/activity/ActivityTimeline';
import { useCan } from '~/modules/auth/session';
import { useCompany, useCompanyEdit } from '~/modules/contacts/companies/useCompanies';
import { ContactsBreadcrumb } from '~/modules/contacts/components/ContactsBreadcrumb';
import { useCustomer, useCustomerEdit } from '~/modules/contacts/customers/useCustomers';
import { LeadHeaderActions } from '~/modules/leads/LeadHeaderActions';
import { usePointsRelation } from '~/modules/loyalty/points/usePointsRelation';
import { usePluginRelations } from '~/modules/plugins/PluginRelations';
import { CompanyPanelDetail } from './details/CompanyPanelDetail';
import { ContactPanelActions, ContactPanelWebsiteLink } from './details/ContactPanelActions';
import { ContactPanelDescription } from './details/ContactPanelDescription';
import { CompanyPanelName, CustomerPanelName } from './details/ContactPanelNames';
import { CompanyPanelSubtitle, CustomerPanelSubtitle } from './details/ContactPanelSubtitle';
import { CustomerPanelDetail } from './details/CustomerPanelDetail';
import { RecordFrame, RecordFrameLoading } from './RecordFrame';
import { RecordWork } from './RecordWork';
import { ACTIVITY_TAB } from './RecordSidePanelTabs';
import type { IRecordSidePanelTab } from './recordSidePanelTypes';
import type { IRecordViewProps } from './recordView';
import { SidePanelFailed } from './SidePanelEmpty';

type PanelNavigation = Omit<IRecordViewProps, 'record'>;

/** Activity; a full page edits the description in a tab of its own. */
const useContactTabs = (
  contentType: 'core:customer' | 'core:company',
  contact: Customer | Company,
): IRecordSidePanelTab[] => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const expanded = usePanelExpanded();

  const activity = {
    value: ACTIVITY_TAB,
    label: t('activity', 'Activity'),
    icon: IconHistory,
    content: (
      <ActivityTimeline
        targetType={contentType === 'core:customer' ? 'customer' : 'company'}
        targetId={contact.id}
      />
    ),
  };

  if (!expanded) return [activity];

  return [
    activity,
    {
      value: 'description',
      label: t('description', 'Description'),
      icon: IconAlignLeft,
      content: (
        <ContactPanelDescription
          contentType={contentType}
          contentId={contact.id}
          value={contact.description || ''}
        />
      ),
    },
  ];
};

/** What a customer's and a company's record share: its picture, actions, tabs and relations. */
const ContactRecord = ({
  contentType,
  contact,
  name,
  website,
  detail,
  onAvatar,
  ...frame
}: PanelNavigation & {
  contentType: 'core:customer' | 'core:company';
  contact: Customer | Company;
  name: string;
  title: ReactNode;
  subtitle: ReactNode;
  website?: string | null;
  detail: ReactNode;
  onAvatar: (avatarUrl: string | null) => Promise<unknown>;
}) => {
  const canEdit = useCan()('contacts.edit');
  const tabs = useContactTabs(contentType, contact);
  const side = contentType === 'core:customer' ? 'customer' : 'company';
  const points = usePointsRelation(side, contact.id);

  // A customer or company is its own contact: plugins list their records of it.
  const relations = usePluginRelations({
    contentType,
    contentId: contact.id,
    contacts: {
      customerIds: side === 'customer' ? [contact.id] : [],
      companyIds: side === 'company' ? [contact.id] : [],
    },
  });

  return (
    <RecordFrame
      {...frame}
      contentType={contentType}
      icon={side === 'customer' ? IconUser : IconBuilding}
      breadcrumb={<ContactsBreadcrumb />}
      avatar={
        <AvatarEditor
          src={contact.avatarUrl}
          name={name}
          canEdit={canEdit}
          size="xl"
          className="size-9"
          onSave={onAvatar}
        />
      }
      actions={
        <>
          <ContactPanelWebsiteLink website={website} />
          <LeadHeaderActions recordType={side} record={contact} />
          <ContactPanelActions
            contentType={contentType}
            contentId={contact.id}
            state={contact.state}
          />
        </>
      }
      detail={
        <>
          <RecordWork type={side} id={contact.id} />
          {detail}
        </>
      }
      tabs={tabs}
      relations={[...relations, ...points]}
    />
  );
};

const CustomerRecord = ({ record, ...navigation }: IRecordViewProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const { data: customer, isPending, error } = useCustomer(record.contentId);
  const edit = useCustomerEdit();

  if (isPending) return <ContactLoading record={record} {...navigation} />;

  if (!customer) return <SidePanelFailed error={error} {...navigation} />;

  return (
    <ContactRecord
      {...navigation}
      contentType="core:customer"
      contact={customer}
      name={customerTitle(customer) || t('untitled', 'Untitled')}
      title={<CustomerPanelName customer={customer} />}
      subtitle={<CustomerPanelSubtitle customer={customer} />}
      detail={<CustomerPanelDetail customer={customer} />}
      onAvatar={(avatarUrl) => edit.mutateAsync({ id: customer.id, avatarUrl })}
    />
  );
};

const CompanyRecord = ({ record, ...navigation }: IRecordViewProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const { data: company, isPending, error } = useCompany(record.contentId);
  const edit = useCompanyEdit();

  if (isPending) return <ContactLoading record={record} {...navigation} />;

  if (!company) return <SidePanelFailed error={error} {...navigation} />;

  return (
    <ContactRecord
      {...navigation}
      contentType="core:company"
      contact={company}
      name={companyTitle(company) || t('untitled', 'Untitled')}
      title={<CompanyPanelName company={company} />}
      subtitle={<CompanyPanelSubtitle company={company} />}
      website={company.website}
      detail={<CompanyPanelDetail company={company} />}
      onAvatar={(avatarUrl) => edit.mutateAsync({ id: company.id, avatarUrl })}
    />
  );
};

const ContactLoading = ({ record, ...navigation }: IRecordViewProps) => (
  <RecordFrameLoading
    {...navigation}
    contentType={record.contentType}
    icon={record.contentType === 'core:company' ? IconBuilding : IconUser}
    breadcrumb={<ContactsBreadcrumb />}
    round
  />
);

/** A saved customer or company. */
export const SidePanelSavedRecord = (props: IRecordViewProps) =>
  props.record.contentType === 'core:company' ? (
    <CompanyRecord {...props} />
  ) : (
    <CustomerRecord {...props} />
  );
