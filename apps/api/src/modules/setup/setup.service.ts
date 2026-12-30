import { recordAudit } from '~/modules/audit/audit.service';
import { type Db, organizations, runAs, withOrg, withSystem } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { config } from '~/config';
import { memberOf } from '~/http/auth';
import { fail } from '~/http/errors';
import { hashPassword } from '~/lib/crypto';
import { subdomainFromHost } from '~/modules/auth/auth.service';
import { insertOrganization } from '~/modules/organizations/organizations.service';

const hasOrganization = async (client: Db) => {
  const [row] = await client.select({ id: organizations.id }).from(organizations).limit(1);

  return Boolean(row);
};

/** A subdomain from the organisation name (`Acme LLC` → `acme-llc`), `default` when nothing is left. */
export const subdomainFromName = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '') || 'default';

export const setupRequired = async (client: Db) =>
  config.setup.enabled && !(await hasOrganization(client));

/**
 * First run: creates the organisation and its owner. Only while the database
 * has no organisation; a lock makes two simultaneous requests safe. With no
 * subdomain given, it is the one sign-in reads from the address setup ran at
 * (`office.example.com` → `office`), else one made from the name.
 */
export const runSetup = async (
  input: {
    organizationName: string;
    subdomain?: string;
    country?: string;
    currency?: string;
    timezone?: string;
    firstName: string;
    lastName?: string;
    email: string;
    password: string;
  },
  host?: string,
  defaultTimezone?: string,
) => {
  if (!config.setup.enabled) {
    throw fail('SETUP_DISABLED', 'Organisations are created by the erxes SaaS service here');
  }

  const passwordHash = await hashPassword(input.password);

  // Before any organisation exists: a system scope, under a lock.
  return withSystem('first-run setup', async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('core:setup'))`);

    if (await hasOrganization(tx)) {
      throw fail('SETUP_DONE', 'This installation is already set up. Sign in instead.');
    }

    const created = await insertOrganization(tx, {
      name: input.organizationName,
      subdomain:
        input.subdomain || subdomainFromHost(host) || subdomainFromName(input.organizationName),
      country: input.country,
      currency: input.currency,
      timezone: input.timezone,
      defaultTimezone,
      owner: {
        email: input.email,
        fullName: [input.firstName, input.lastName].filter(Boolean).join(' '),
        passwordHash,
      },
    });

    // Recorded as the new owner, in the new organisation's log.
    await withOrg(created.organization.id, async (own) => {
      const owner = await memberOf(created.organization.id, created.owner.id);

      if (!owner) throw new Error('setup: the new owner is not an active member');

      await runAs(owner, () =>
        recordAudit(own, {
          action: 'organization.created',
          targetType: 'organization',
          targetId: created.organization.id,
          targetLabel: created.organization.name,
        }),
      );
    });

    return created;
  });
};
