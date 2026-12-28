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
import type { Changes } from '~/lib/changes';
import { lockOrganization } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { publishMemberEvents } from '~/modules/users/memberEvents';
import { recordAudit } from '~/modules/audit/audit.service';

const withEmail = (email: string) => eq(sql`lower(${users.email})`, email.toLowerCase());

const audit = (
  tx: Transaction,
  action: 'user.role_changed' | 'user.enabled',
  user: { id: string; email: string | null },
  changes: Changes,
) =>
  recordAudit(tx, {
    action,
    targetType: 'user',
    targetId: user.id,
    targetLabel: user.email,
    changes,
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
      .returning({ id: users.id, email: users.email, kind: users.kind }),
  );

  await audit(tx, 'user.role_changed', owner, { role: [null, 'owner'] });
  await publishMemberEvents(tx, 'created', [owner]);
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

  if (member.role !== 'owner')
    await audit(tx, 'user.role_changed', member, { role: [member.role, 'owner'] });

  if (member.status === 'disabled')
    await audit(tx, 'user.enabled', member, { status: ['disabled', 'active'] });

  await publishMemberEvents(
    tx,
    member.status === 'disabled' ? 'enabled' : 'updated',
    [member],
    ['role', 'status', 'canSignIn'],
  );
};

const demotePrevious = async (tx: Transaction, { email, previousEmail }: SaasOwnerChange) => {
  if (!previousEmail || previousEmail.toLowerCase() === email.toLowerCase()) return;

  const [previous] = await tx
    .update(users)
    .set({ role: 'admin', updatedAt: sql`now()` })
    .where(and(withEmail(previousEmail), eq(users.role, 'owner'), eq(users.isSupport, false)))
    .returning({ id: users.id, email: users.email, kind: users.kind });

  if (!previous) return;

  await audit(tx, 'user.role_changed', previous, { role: ['owner', 'admin'] });
  await publishMemberEvents(tx, 'updated', [previous], ['role']);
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
