import type { CUSTOMER_STATES } from '@erxes/core-db/enums';
import type { ConditionGroup, CursorQuery } from '@erxes/core-contract';
import { companies, customerCompanies, customers, type Db } from '@erxes/core-db';
import { and, eq, ilike, inArray, or, type SQL, sql } from 'drizzle-orm';
import { boundedList } from '~/lib/boundedList';
import { keysetPage } from '~/lib/keyset';
import { matchEveryWord } from '~/lib/search';
import { linkColumns, linkOrder } from '~/modules/customers/customerLinks';
import { hasAnyTag } from '~/modules/tags/tagLinks';
import { type DataSortInput, dataSort } from '~/modules/views/dataFilterFields';
import { compileRecordFilter } from '~/modules/views/recordFilter';
import { findCompany, selectCompanies } from './companyRows';

interface CompanyQuery {
  search?: string;
  state?: (typeof CUSTOMER_STATES)[number];
  leadStageId?: string;
  ownerId?: string;
  tagIds?: string[];
  customerId?: string;
  ids?: string[];
  /** The list's filter as JSON, or a saved view's. */
  filter?: string | ConditionGroup | null;
}

/** Companies the customer is linked to. */
const linkedTo = (client: Db, customerId: string) =>
  inArray(
    companies.id,
    client
      .select({ id: customerCompanies.companyId })
      .from(customerCompanies)
      .where(eq(customerCompanies.customerId, customerId)),
  );

const searchFor = (search: string) =>
  matchEveryWord(search, (pattern, phonePattern) =>
    or(
      // Names, emails, phones and code, in one trigram-indexed column.
      sql`${companies.searchText} LIKE ${pattern.toLowerCase()}`,
      pattern === phonePattern
        ? undefined
        : sql`${companies.searchText} LIKE ${phonePattern.toLowerCase()}`,
      ilike(companies.website, pattern),
      ilike(companies.industry, pattern),
      ilike(companies.code, pattern),
      ilike(companies.registrationNumber, pattern),
    ),
  );

/** The list's conditions (filters, advanced filter, search): the list and exports use the same. */
export const companyListWhere = async (client: Db, query: CompanyQuery) => {
  const filters: (SQL | undefined)[] = [
    // Company leads have their own views (and lead fields).
    await compileRecordFilter(
      client,
      query.state === 'lead' ? 'company_lead' : 'company',
      query.filter,
    ),
    query.state ? eq(companies.state, query.state) : undefined,
    query.leadStageId ? eq(companies.leadStageId, query.leadStageId) : undefined,
    query.ownerId ? eq(companies.ownerId, query.ownerId) : undefined,
    query.tagIds?.length ? hasAnyTag('company', companies.id, query.tagIds) : undefined,
    query.customerId ? linkedTo(client, query.customerId) : undefined,
    query.ids ? inArray(companies.id, query.ids.length ? query.ids : ['']) : undefined,
    query.search ? searchFor(query.search) : undefined,
  ];

  return and(...filters);
};

export const listCompanies = (client: Db, query: CursorQuery & CompanyQuery & DataSortInput) =>
  boundedList(Boolean(query.filter || query.search || query.sortField), async () =>
    keysetPage(
      client,
      {
        table: companies,
        id: companies.id,
        createdAt: companies.createdAt,
        sort: await dataSort(client, query.state === 'lead' ? 'company_lead' : 'company', query),
      },
      await companyListWhere(client, query),
      query,
      (where, orderBy, limit) =>
        selectCompanies(client)
          .where(where)
          .orderBy(...orderBy)
          .limit(limit),
    ),
  );

/** The company's people with their links: main contact first, then current, then former. */
export const companyPeople = async (client: Db, id: string) => {
  await findCompany(client, id);

  // A window, not a page: the company panel reads one list.
  const data = await client
    .select({
      id: customers.id,
      firstName: customers.firstName,
      lastName: customers.lastName,
      primaryEmail: customers.primaryEmail,
      primaryPhone: customers.primaryPhone,
      avatarUrl: customers.avatarUrl,
      state: customers.state,
      link: linkColumns,
    })
    .from(customerCompanies)
    .innerJoin(customers, eq(customers.id, customerCompanies.customerId))
    .where(eq(customerCompanies.companyId, id))
    .orderBy(...linkOrder)
    .limit(500);

  return { data };
};
