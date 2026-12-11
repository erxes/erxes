export const CONTACTS_TOUR = {
  kind: 'tour',
  title: 'Find your way in Contacts',
  path: '/contacts/customers',
  steps: [
    { label: 'All customers', title: 'Saved views', note: 'Switch between lists you keep.' },
    { label: 'Filter', title: 'Filter the list', note: 'Show only who you look for.' },
    { label: 'Companies', title: 'Open Companies', advance: 'click' },
    {
      path: '/contacts/companies',
      label: 'Add Company',
      title: 'Add a company',
      note: 'It opens an empty form.',
    },
  ],
};
