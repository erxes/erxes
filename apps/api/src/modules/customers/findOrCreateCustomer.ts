import type { coreContract } from '@erxes/core-contract';
import type { InferContractRouterInputs } from '@orpc/contract';
import {
  callerUserId,
  customers,
  type Db,
  newId,
  organizations,
  requestOrgId,
} from '@erxes/core-db';
import { arrayContains, arrayOverlaps, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { normalizeEmail, normalizePhone } from '~/lib/contacts';
import { lockKeys } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { contactCreated } from '~/modules/activities/contactHistory';
import { planLeadOnCreate, recordLeadSteps } from '~/modules/leads/lifecycle';
import { findCustomer } from './customerRows';

type Contact = InferContractRouterInputs<typeof coreContract>['customers']['findOrCreate'];

const spellingsOf = async (client: Db, phone: string) => {
  const local = /^(?:\+?976)?(\d{8})$/.exec(phone)?.[1];

  if (!local) return [phone];

  const [organization] = await client
    .select({ country: organizations.country })
    .from(organizations)
    .limit(1);

  return organization?.country === 'MN' ? [`+976${local}`, `976${local}`, local] : [phone];
};

type SharedPhone = 'oldest' | 'nobody';

/**
 * The customer with this email or phone, as a primary one or among the others. A phone several
 * customers hold alike is the oldest one's, or nobody's.
 */
const findByContact = async (
  client: Db,
  email: string | null,
  phone: string | null,
  spellings: string[],
  sharedPhone: SharedPhone,
) => {
  const exactMain = sql<boolean>`coalesce(${customers.primaryPhone} = ${phone ?? ''}, false)`;
  const main = sql<boolean>`coalesce(${inArray(customers.primaryPhone, spellings)}, false)`;

  const [found, next] = await client
    .select({ id: customers.id, exactMain, main })
    .from(customers)
    .where(
      or(
        email
          ? or(eq(customers.primaryEmail, email), arrayContains(customers.emails, [email]))
          : undefined,
        spellings.length
          ? or(
              inArray(customers.primaryPhone, spellings),
              arrayOverlaps(customers.phones, spellings),
            )
          : undefined,
      ),
    )
    .orderBy(
      sql`coalesce(${customers.primaryEmail} = ${email ?? ''}, false) DESC`,
      desc(exactMain),
      desc(main),
      sql`${phone ?? ''} = any(${customers.phones}) DESC`,
      asc(customers.createdAt),
      asc(customers.id),
    )
    .limit(2);

  const shared = phone && found && !found.exactMain && next?.main === found.main;

  return shared && sharedPhone === 'nobody' ? undefined : found;
};

/**
 * The customer with this email or phone (also among their other emails and
 * phones), or a new one. Calls for the same email or phone run one at a time,
 * so two at once never make two customers. In Mongolia a phone matches with or
 * without +976. With only a name it creates one. Signing in passes `nobody`: a
 * phone that could be several customers' opens none of theirs.
 */
export const findOrCreateCustomer = async (
  client: Db,
  input: Contact,
  { sharedPhone = 'oldest' }: { sharedPhone?: SharedPhone } = {},
) => {
  const email = input.primaryEmail ? normalizeEmail(input.primaryEmail) : null;
  const phone = input.primaryPhone ? normalizePhone(input.primaryPhone) : null;
  const spellings = phone ? await spellingsOf(client, phone) : [];

  // Advisory locks span organisations, so the key names the organisation.
  const orgId = requestOrgId();

  await lockKeys(client, [
    ...(email ? [`customer:${orgId}:email:${email}`] : []),
    ...spellings.map((spelling) => `customer:${orgId}:phone:${spelling}`),
  ]);

  // A name alone matches nobody: names repeat, so it always makes a new customer.
  const found =
    email || phone ? await findByContact(client, email, phone, spellings, sharedPhone) : undefined;

  if (found)
    return {
      customer: await findCustomer(client, found.id),
      created: false,
    };

  const lead = await planLeadOnCreate(client, {
    state: input.state ?? 'customer',
    source: input.source,
    sourceDetails: input.sourceDetails,
  });

  const row = oneRow(
    await client
      .insert(customers)
      .values({
        ...lead.set,
        id: newId(),
        state: input.state ?? 'customer',
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
        primaryEmail: email,
        emails: email ? [email] : [],
        primaryPhone: phone,
        phones: phone ? [phone] : [],
        createdBy: callerUserId(),
      })
      .returning({ id: customers.id }),
  );

  await recordLeadSteps(client, 'customer', [{ id: row.id, steps: lead.steps }]);
  await contactCreated(client, 'customer', await findCustomer(client, row.id));

  return {
    customer: await findCustomer(client, row.id),
    created: true,
  };
};
