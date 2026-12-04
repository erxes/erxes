import { companies, customers, type Db } from '@erxes/core-db';
import { isNotNull } from 'drizzle-orm';
import { createCompany, updateCompany } from '~/modules/companies/companies.service';
import { createCustomer, updateCustomer } from '~/modules/customers/customers.service';
import type { MsdCustomer } from './catalog';
import { emptyPlan, type Plan, type Planned } from './plan';

const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '');

/** A company in Business Central is a company here; anyone else is a customer (a person). */
const isCompany = (customer: MsdCustomer) => customer.Partner_Type?.toLowerCase() === 'company';

/**
 * The customers and companies with a code, what Business Central's numbers are
 * matched with. All of them, not by a list of numbers: a list as long as a
 * large customer page passes Postgres' limit on a query's parameters.
 */
const contactsOf = async (tx: Db) => {
  const [people, firms] = await Promise.all([
    tx
      .select({
        id: customers.id,
        code: customers.code,
        firstName: customers.firstName,
        lastName: customers.lastName,
        primaryPhone: customers.primaryPhone,
        primaryEmail: customers.primaryEmail,
      })
      .from(customers)
      .where(isNotNull(customers.code)),
    tx
      .select({
        id: companies.id,
        code: companies.code,
        primaryName: companies.primaryName,
        primaryPhone: companies.primaryPhone,
        primaryEmail: companies.primaryEmail,
      })
      .from(companies)
      .where(isNotNull(companies.code)),
  ]);

  return {
    people: new Map(people.map((person) => [person.code, person])),
    firms: new Map(firms.map((firm) => [firm.code, firm])),
  };
};

type Contacts = Awaited<ReturnType<typeof contactsOf>>;

/** One Business Central customer against the contact with its number: a row to create or update, or null when they match. */
const rowOf = (
  row: MsdCustomer,
  { people, firms }: Contacts,
): ['create' | 'update', Planned] | null => {
  const name = row.Name || row.No;
  const phone = row.Phone_No || null;
  const email = row.E_Mail?.toLowerCase() || null;
  const type = isCompany(row) ? 'company' : 'customer';
  const msd = { type, name, phone, email };
  const fields = { ...(phone && { primaryPhone: phone }), ...(email && { primaryEmail: email }) };
  const person = people.get(row.No);
  const firm = person ? undefined : firms.get(row.No);

  if (!person && !firm) {
    return [
      'create',
      {
        row: { code: row.No, name, id: null, msd, erxes: null },
        apply: (into) =>
          type === 'company'
            ? createCompany(into, { primaryName: name, code: row.No, ...fields })
            : createCustomer(into, { firstName: name, code: row.No, ...fields }),
      },
    ];
  }

  const contact = person
    ? {
        name: [person.firstName, person.lastName].filter(Boolean).join(' '),
        phone: person.primaryPhone,
        email: person.primaryEmail,
      }
    : { name: firm?.primaryName, phone: firm?.primaryPhone, email: firm?.primaryEmail };

  const id = person?.id ?? firm?.id ?? '';

  const same =
    contact.name === name &&
    (!phone || digits(contact.phone).endsWith(digits(phone))) &&
    (!email || contact.email?.toLowerCase() === email);

  if (same) return null;

  return [
    'update',
    {
      row: {
        code: row.No,
        name,
        id,
        msd,
        erxes: {
          type: person ? 'customer' : 'company',
          name: contact.name ?? null,
          phone: contact.phone ?? null,
          email: contact.email ?? null,
        },
      },
      apply: (into) =>
        person
          ? updateCustomer(into, id, { firstName: name, lastName: null, ...fields })
          : updateCompany(into, id, { primaryName: name, ...fields }),
    },
  ];
};

/**
 * Customers and companies against Business Central's customers, by code: a
 * company there is a company here, anyone else a customer. No deletes: a
 * contact with a code Business Central doesn't know may be the organisation's own.
 */
export const planCustomers = async (tx: Db, rows: MsdCustomer[]): Promise<Plan> => {
  const plan = emptyPlan();

  const contacts = await contactsOf(tx);

  for (const row of rows) {
    const found = rowOf(row, contacts);

    if (found) plan[found[0]].push(found[1]);
    else plan.matched += 1;
  }

  return plan;
};
