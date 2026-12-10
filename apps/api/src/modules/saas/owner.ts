import type { SaasOwnerChange } from '@erxes/core-contract';
import {
  newId,
  organizations,
  runAs,
  system,
  type Transaction,
  users,
  withOrg,
} from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { lockOrganization } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';

const withEmail = (email: string) => eq(sql`lower(${users.email})`, email.toLowerCase());

const auditRole = (
  tx: Transaction,
  user: { id: string; email: string | null },
  before: string | null,
  after: string,
) =>
  recordAudit(tx, {
    action: 'user.role_changed',
    targetType: 'user',
    targetId: user.id,
    targetLabel: user.email,
    changes: { role: [before, after] },
    metadata: { method: 'erxes_io' },
  });

const assertOpen = async (tx: Transaction) => {
  const [org] = await tx
    .select({ deletedAt: organizations.deletedAt })
    .from(organizations)
    .limit(1);

  if (!org) throw fail('NOT_FOUND', 'No such workspace');

  if (org.deletedAt) throw fail('WORKSPACE_DELETED', 'The workspace was deleted: restore it first');
};

const addOwner = async (tx: Transaction, input: SaasOwnerChange) => {
  const owner = oneRow(
    await tx
      .insert(users)
      .values({
        id: newId(),
        email: input.email.toLowerCase(),
        fullName: input.fullName,
        role: 'owner',
        status: 'active',
      })
      .returning({ id: users.id, email: users.email }),
  );

  await auditRole(tx, owner, null, 'owner');
};

const promoteToOwner = async (tx: Transaction, input: SaasOwnerChange) => {
  const [member] = await tx.select().from(users).where(withEmail(input.email)).limit(1);

  if (!member) return addOwner(tx, input);

  if (member.kind !== 'member' || member.isSupport)
    throw fail('NOT_ALLOWED', `${input.email} can’t own a workspace`);

  await tx
    .update(users)
    .set({
      role: 'owner',
      status: 'active',
      canSignIn: true,
      offWithPlugin: false,
      updatedAt: sql`now()`,
    })
    .where(eq(users.id, member.id));

  if (member.role !== 'owner') await auditRole(tx, member, member.role, 'owner');
};

const demotePrevious = async (tx: Transaction, { email, previousEmail }: SaasOwnerChange) => {
  if (!previousEmail || previousEmail.toLowerCase() === email.toLowerCase()) return;

  const [previous] = await tx
    .update(users)
    .set({ role: 'admin', updatedAt: sql`now()` })
    .where(and(withEmail(previousEmail), eq(users.role, 'owner'), eq(users.isSupport, false)))
    .returning({ id: users.id, email: users.email });

  if (previous) await auditRole(tx, previous, 'owner', 'admin');
};

export const setWorkspaceOwner = (orgId: string, input: SaasOwnerChange) =>
  runAs(system('saas: owner change'), () =>
    withOrg(orgId, async (tx) => {
      await lockOrganization(tx);
      await assertOpen(tx);
      await promoteToOwner(tx, input);
      await demotePrevious(tx, input);

      return { email: input.email.toLowerCase() };
    }),
  );
