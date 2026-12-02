import type { CursorQuery, UserFields } from '@erxes/core-contract';
import { caller, db, type Db, users } from '@erxes/core-db';
import { and, eq, ilike, inArray, ne, or, type SQL, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { diffRows } from '~/lib/changes';
import { keysetPage } from '~/lib/keyset';
import { oneRow } from '~/lib/rows';
import { matchEveryWord } from '~/lib/search';
import { recordAudit } from '~/modules/audit/audit.service';
import { hashPassword } from '~/lib/crypto';
import { notify } from '~/modules/notifications/notifications.service';
import { assertAssignable, assertNotAbove } from '~/modules/roles/roles.service';
import { profileChanges } from './userProfile';
import {
  allowedTo,
  assertTeamManager,
  findUser,
  lockTeam,
  otherActiveOwners,
  type UserRow,
} from './userRows';
import { compileUserFilter } from './userFilter';
import { asPlugin, assertNotBot } from './withoutSignIn.service';

type Status = UserRow['status'];

type Kind = UserRow['kind'];

/** Every word in the email, a name, the username, the employee id or the code. */
export const userSearch = (search: string) =>
  matchEveryWord(search, (pattern) =>
    or(
      ilike(users.email, pattern),
      ilike(users.fullName, pattern),
      ilike(users.username, pattern),
      ilike(users.shortName, pattern),
      ilike(users.employeeId, pattern),
      ilike(users.code, pattern),
    ),
  );

export const listUsers = async (
  client: Db,
  query: CursorQuery & {
    search?: string;
    status?: Status;
    isActive?: boolean;
    role?: string;
    permission?: string;
    canSignIn?: boolean;
    kind?: Kind;
    ids?: string[];
    filter?: string;
  },
) => {
  const filters: (SQL | undefined)[] = [];

  if (query.canSignIn !== undefined) {
    filters.push(eq(users.canSignIn, query.canSignIn));
  }

  const kind = query.kind ?? (caller().type === 'plugin' ? 'member' : undefined);

  if (kind) filters.push(eq(users.kind, kind));

  if (query.status) {
    filters.push(eq(users.status, query.status));
  }

  if (query.isActive !== undefined) {
    filters.push(query.isActive ? ne(users.status, 'disabled') : eq(users.status, 'disabled'));
  }

  if (query.role) {
    filters.push(eq(users.role, query.role));
  }

  if (query.permission) {
    filters.push(allowedTo(client, query.permission));
  }

  // erxes support is not on the team, but records they touched still name them by id.
  filters.push(
    query.ids ? inArray(users.id, query.ids.length ? query.ids : ['']) : eq(users.isSupport, false),
  );

  if (query.search) {
    filters.push(userSearch(query.search));
  }

  filters.push(compileUserFilter(query.filter));

  return keysetPage(
    client,
    { table: users, id: users.id, createdAt: users.createdAt },
    and(...filters),
    query,
    (where, orderBy, limit) =>
      client
        .select()
        .from(users)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

export const getUser = (client: Db, id: string) => findUser(client, id);

/** Who may change `target`'s email and role: owners guard owners, nobody changes their own role. */
const checkUserChange = async (
  tx: Db,
  target: UserRow,
  change: { email?: string | null; role?: string },
) => {
  const me = caller('user');
  const self = target.id === me.userId;

  // erxes support's own address is erxes.io's: another one would get mail after the visit.
  if (me.support && self && change.email !== undefined && change.email !== target.email) {
    throw fail('NOT_ALLOWED', 'erxes support keeps the address erxes.io gave it');
  }

  if (!self) {
    assertTeamManager();
    await assertNotAbove(tx, target.role);
  }

  // An owner's email is how they sign in: only owners change it.
  const ownerEmail = change.email && change.email !== target.email && target.role === 'owner';

  if (ownerEmail && !self && me.role !== 'owner') {
    throw fail('OWNER_ONLY', 'Only an owner can change an owner’s email');
  }

  if (!change.role || change.role === target.role) {
    return;
  }

  if (self) {
    throw fail('OWN_ROLE', 'You cannot change your own role');
  }

  if (change.role === 'owner' && target.kind === 'agent') {
    throw fail(
      'NOT_ALLOWED',
      `${target.fullName ?? 'The agent'} is an agent: it can’t be an owner`,
    );
  }

  // Only owners grant or remove owner rights.
  if ((change.role === 'owner' || target.role === 'owner') && me.role !== 'owner') {
    throw fail('OWNER_ONLY', 'Only an owner can change owner rights');
  }

  // The role exists, and gives nothing beyond what the assigner can do.
  await assertAssignable(tx, change.role);

  if (
    target.role === 'owner' &&
    target.status === 'active' &&
    (await otherActiveOwners(tx, target.id)) === 0
  ) {
    throw fail('LAST_OWNER', 'The organisation must keep an active owner');
  }
};

/** Audits a member's change, and tells them when someone else changed their role. */
const announceUserChange = async (tx: Db, before: UserRow, after: UserRow) => {
  const changes = diffRows(before, after, ['lastSeenAt']);

  if (!changes) {
    return;
  }

  if (changes.role && before.id !== caller('user').userId) {
    await notify(tx, {
      userIds: [after.id],
      kind: 'core.user.role_changed',
      title: 'Your role was changed',
      body: `${before.role} → ${after.role}`,
      priority: 'high',
      entityType: 'user',
      entityId: after.id,
      data: { changes: { role: changes.role } },
    });
  }

  await recordAudit(tx, {
    action: changes.role ? 'user.role_changed' : 'user.updated',
    targetType: 'user',
    targetId: after.id,
    targetLabel: after.email ?? after.fullName ?? after.id,
    changes,
  });
};

/** Saves profile, email and role changes; whoever signs in keeps an email. */
const saveChanges = async (tx: Db, target: UserRow, input: UserFields) => {
  const email = input.email === null ? null : input.email?.trim().toLowerCase();

  if (email === null && target.canSignIn) {
    throw fail('EMAIL_REQUIRED', 'A member who signs in keeps an email');
  }

  const row = oneRow(
    await tx
      .update(users)
      .set({
        ...profileChanges(input, target),
        email,
        role: input.role,
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, target.id))
      .returning(),
  );

  await announceUserChange(tx, target, row);

  return row;
};

export const updateUser = async (id: string, input: UserFields) => {
  const tx = db();

  if (caller().type === 'plugin') {
    if (input.role) throw fail('NOT_ALLOWED', 'Plugins never change a role');

    return asPlugin(id, (target) => saveChanges(tx, target, input));
  }

  return lockTeam(tx, async () => {
    const target = await findUser(tx, id, true);

    assertNotBot(target);
    await checkUserChange(tx, target, {
      email: input.email?.trim().toLowerCase(),
      role: input.role,
    });

    return saveChanges(tx, target, input);
  });
};

/**
 * Under the team lock: a manager acting on another member, where only owners
 * act on owners. `fn` gets the locked target row.
 */
export const manageMember = <T>(
  tx: Db,
  id: string,
  refusals: { self: string; owner: string },
  fn: (target: UserRow) => Promise<T>,
) =>
  lockTeam(tx, async () => {
    assertTeamManager();

    const me = caller('user');
    const target = await findUser(tx, id, true);

    assertNotBot(target);

    if (target.id === me.userId) {
      throw fail('OWN_ACCOUNT', refusals.self);
    }

    if (target.role === 'owner' && me.role !== 'owner') {
      throw fail('OWNER_ONLY', refusals.owner);
    }

    await assertNotAbove(tx, target.role);

    return fn(target);
  });

/** Old erxes "Reset password": a manager sets another member's password. */
export const setUserPassword = async (id: string, password: string) => {
  const passwordHash = await hashPassword(password);
  const tx = db();

  return manageMember(
    tx,
    id,
    {
      self: 'Change your own password from your profile',
      owner: 'Only an owner can set an owner’s password',
    },
    async (target) => {
      if (!target.canSignIn) {
        throw fail('NOT_ALLOWED', 'They don’t sign in: let them sign in first');
      }

      const row = oneRow(
        await tx
          .update(users)
          .set({
            passwordHash,
            // Their sessions end: whoever had the old password is out.
            sessionVersion: sql`${users.sessionVersion} + 1`,
            // Someone invited can sign in now; a disabled member stays disabled.
            ...(target.status === 'invited' ? { status: 'active' as const } : {}),
            updatedAt: sql`now()`,
          })
          .where(eq(users.id, id))
          .returning(),
      );

      await notify(tx, {
        userIds: [id],
        kind: 'core.user.password_set',
        title: 'Your password was changed by an admin',
        body: 'If you did not ask for this, contact an owner of your organisation.',
        priority: 'high',
        entityType: 'user',
        entityId: id,
      });
      await recordAudit(tx, {
        action: 'user.password_set',
        targetType: 'user',
        targetId: id,
        targetLabel: row.email ?? row.id,
      });

      return row;
    },
  );
};

/** Disables or enables `target`: either way their sessions end. */
const applyDisabled = async (tx: Db, target: UserRow, disabled: boolean) => {
  if (disabled && target.role === 'owner' && (await otherActiveOwners(tx, target.id)) === 0) {
    throw fail('LAST_OWNER', 'The organisation must keep an active owner');
  }

  // Enabling returns a member to where they were: someone invited who never
  // set a password is still invited; everyone else is active again.
  const status: Status = disabled
    ? 'disabled'
    : target.canSignIn && target.invitedBy && !target.passwordHash
      ? 'invited'
      : 'active';

  const row = oneRow(
    await tx
      .update(users)
      // Either way old sessions end: enabling doesn't bring back tokens issued before.
      .set({ status, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: sql`now()` })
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

  return row;
};

export const setUserDisabled = async (id: string, disabled: boolean) => {
  const tx = db();

  if (caller().type === 'plugin')
    return asPlugin(id, (target) => applyDisabled(tx, target, disabled));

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
