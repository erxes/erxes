import { caller, db, type Db, users } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { publishMemberEvents } from './memberEvents';
import { otherActiveOwners, type UserRow } from './userRows';
import { manageMember } from './users.service';
import { asPlugin } from './withoutSignIn.service';

/** Disables or enables `target`: either way their sessions end. */
const applyDisabled = async (tx: Db, target: UserRow, disabled: boolean) => {
  if (disabled && target.role === 'owner' && (await otherActiveOwners(tx, target.id)) === 0) {
    throw fail('LAST_OWNER', 'The organisation must keep an active owner');
  }

  // Enabling returns a member to where they were: someone invited who never
  // set a password is still invited; everyone else is active again.
  const status: UserRow['status'] = disabled
    ? 'disabled'
    : target.canSignIn && target.invitedBy && !target.passwordHash
      ? 'invited'
      : 'active';

  const row = oneRow(
    await tx
      .update(users)
      // Either way old sessions end: enabling doesn't bring back tokens issued before.
      .set({
        status,
        offWithPlugin: false,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, target.id))
      .returning(),
  );

  await recordAudit(tx, {
    action: disabled ? 'user.disabled' : 'user.enabled',
    targetType: 'user',
    targetId: target.id,
    targetLabel: row.email ?? row.fullName ?? row.id,
    changes: { status: [target.status, status] },
  });
  await publishMemberEvents(tx, disabled ? 'disabled' : 'enabled', [row], ['status']);

  return row;
};

export const setUserDisabled = async (id: string, disabled: boolean) => {
  const tx = db();

  if (caller().type === 'plugin')
    return asPlugin(id, (target) => {
      if (target.plugin && !disabled)
        throw fail('NOT_ALLOWED', 'A person switches a bot back on, in Settings › Team members');

      return applyDisabled(tx, target, disabled);
    });

  return manageMember(
    tx,
    id,
    {
      self: 'You cannot disable or enable your own account',
      owner: 'Only an owner can disable or enable an owner',
    },
    (target) => applyDisabled(tx, target, disabled),
  );
};
