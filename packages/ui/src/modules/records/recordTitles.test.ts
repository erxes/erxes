import { expect, it } from 'vite-plus/test';
import { companyTitle, customerTitle } from './contacts';
import { productTitle } from './products';

const contact = { primaryEmail: 'sales@example.org', primaryPhone: '555' };

it('prefers a name and falls back to email, phone, then blank', () => {
  expect(companyTitle({ ...contact, primaryName: 'Studio' })).toBe('Studio');
  expect(companyTitle({ ...contact, primaryName: null })).toBe(contact.primaryEmail);
  expect(companyTitle({ ...contact, primaryName: null, primaryEmail: null })).toBe(
    contact.primaryPhone,
  );
  expect(companyTitle({ primaryName: null, primaryEmail: null, primaryPhone: null })).toBe('');
  expect(customerTitle({ ...contact, firstName: 'Alex', middleName: null, lastName: 'Lee' })).toBe(
    'Alex Lee',
  );
});

it('shows a separator only when a product has a code', () => {
  expect(productTitle({ name: 'Lamp', code: null })).toBe('Lamp');
  expect(productTitle({ name: 'Lamp', code: 'L2' })).toBe('Lamp · L2');
});
