import type { Company, Customer } from '@erxes/core-contract';
import { RecordChip } from 'erxes-ui';
import { type ContactSide, useContactLinks } from '~/modules/contacts/components/useContactLinks';
import { LeadStagePicker } from '~/modules/leads/LeadStagePicker';

/** The contact's main company or person, a click away; nothing while none is linked. */
const MainLink = ({ side, id }: { side: ContactSide; id: string }) => {
  const links = useContactLinks(side, id).query.data?.filter(({ link }) => !link.endedAt) ?? [];
  const main = links.find(({ link }) => link.isPrimaryContact) ?? links[0];

  if (!main) return null;

  return (
    <RecordChip
      record={{
        contentType: side === 'core:customer' ? 'core:company' : 'core:customer',
        contentId: main.id,
      }}
      name={main.name}
      avatarUrl={main.avatarUrl}
      loading={false}
      failed={false}
    />
  );
};

/** Under a customer's name: a lead's stage, their position and their company. */
export const CustomerPanelSubtitle = ({ customer }: { customer: Customer }) => (
  <>
    <LeadStagePicker recordType="customer" record={customer} />
    {customer.position && <span className="text-muted-foreground">{customer.position}</span>}
    <MainLink side="core:customer" id={customer.id} />
  </>
);

/** Under a company's name: a lead's stage, its industry and its main contact. */
export const CompanyPanelSubtitle = ({ company }: { company: Company }) => (
  <>
    <LeadStagePicker recordType="company" record={company} />
    {company.industry && <span className="text-muted-foreground">{company.industry}</span>}
    <MainLink side="core:company" id={company.id} />
  </>
);
