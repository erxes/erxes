import type { NewMember } from '@erxes/core-contract';
import { apiKeys, caller, callerUserId, db, type Db, newId, users } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { lockOrganization } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { sendInvitations } from '~/modules/auth/tokens.service';
import { assertAssignable } from '~/modules/roles/roles.service';
import { publishMemberEvents } from './memberEvents';
import { profileChanges } from './userProfile';
import { findUser, type UserRow } from './userRows';

const labelOf = (row: UserRow) => row.email ?? row.fullName ?? row.id;

/** Someone on the team who doesn't sign in: no invitation, no password, no seat. */
const botPlugin = (bot: boolean | undefined) => {
  const who = caller();

  if (!bot) return null;

  if (who.type !== 'plugin') throw fail('NOT_ALLOWED', 'Only a plugin adds a bot');

  return who.plugin;
};

export const addMember = async (client: Db, { bot, ...input }: NewMember) => {
  const role = input.role ?? 'member';
  const plugin = botPlugin(bot);

  if (caller().type === 'plugin') {
    if (role !== 'member') throw fail('NOT_ALLOWED', 'Plugins add members with the member role');
  } else {
    await assertAssignable(client, role);
  }

  const row = oneRow(
    await client
      .insert(users)
      .values({
        ...profileChanges(input),
        id: newId(),
        email: input.email?.trim().toLowerCase() || null,
        role,
        status: 'active',
        canSignIn: false,
        kind: plugin ? 'bot' : 'member',
        plugin,
        invitedBy: callerUserId(),
      })
      .returning(),
  );

  await recordAudit(client, {
    action: 'user.added',
    targetType: 'user',
    targetId: row.id,
    targetLabel: labelOf(row),
    metadata: { role, canSignIn: false, ...(plugin ? { bot: plugin } : {}) },
  });
  await publishMemberEvents(client, 'created', [row]);

  return row;
};

/** Lets a member who doesn't sign in join: they are invited at their email. */
export const allowSignIn = async (target: UserRow, email: string | undefined) => {
  const tx = db();
  const address = email?.trim().toLowerCase() ?? target.email;

  if (target.canSignIn) return target;

  assertNotBot(target);

  if (target.kind === 'agent')
    throw fail('NOT_ALLOWED', `${target.fullName ?? 'The agent'} is an agent: it never signs in`);

  if (!address) throw fail('EMAIL_REQUIRED', 'Give them an email to be invited at');

  const row = oneRow(
    await tx
      .update(users)
      .set({
        email: address,
        canSignIn: true,
        // A disabled member stays disabled; whoever comes back starts invited.
        ...(target.status === 'disabled' ? {} : { status: 'invited' as const }),
        invitedBy: callerUserId(),
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, target.id))
      .returning(),
  );

  if (row.status === 'invited') await sendInvitations(tx, [{ id: row.id, email: address }]);

  await recordAudit(tx, {
    action: 'user.sign_in_allowed',
    targetType: 'user',
    targetId: row.id,
    targetLabel: labelOf(row),
  });
  await publishMemberEvents(tx, 'updated', [row], ['canSignIn', 'email', 'status']);

  return row;
};

/** Keeps them on the team without sign-in: sessions, password, two-factor and API keys end. */
export const stopSignIn = async (target: UserRow) => {
  const tx = db();

  if (target.role === 'owner') throw fail('OWNER_SIGNS_IN', 'Owners always sign in');

  if (!target.canSignIn) return target;

  const row = oneRow(
    await tx
      .update(users)
      .set({
        canSignIn: false,
        ...(target.status === 'invited' ? { status: 'active' as const } : {}),
        passwordHash: null,
        // Their password goes on opening the apps they use, and nothing else.
        appPasswordHash: sql`coalesce(${users.passwordHash}, ${users.appPasswordHash})`,
        totpSecretId: null,
        totpPendingSecretId: null,
        totpEnabledAt: null,
        recoveryCodes: null,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, target.id))
      .returning(),
  );

  await tx.delete(apiKeys).where(eq(apiKeys.userId, target.id));
  await recordAudit(tx, {
    action: 'user.sign_in_stopped',
    targetType: 'user',
    targetId: row.id,
    targetLabel: labelOf(row),
  });
  await publishMemberEvents(tx, 'updated', [row], ['canSignIn', 'status']);

  return row;
};

/** What a plugin whose app signs members in (`users:app_sign_in`) keeps in step for all of them. */
const SHARED_FIELDS = new Set(['fullName', 'firstName', 'lastName', 'phone', 'employeeId']);

/**
 * A plugin (`users:write`) changes members who don't sign in, never their role: it can't reach
 * an account that signs in, but for the profile (`fields`) an app that signs them in shares. The
 * organisation's team lock keeps it in line with members' changes.
 */
export const asPlugin = async <T>(
  id: string,
  fn: (target: UserRow) => Promise<T>,
  fields?: string[],
) => {
  const tx = db();

  await lockOrganization(tx);

  const target = await findUser(tx, id, true);

  const shared =
    fields?.every((field) => SHARED_FIELDS.has(field)) &&
    caller('plugin').scopes.includes('users:app_sign_in') &&
    !target.isSupport;

  if ((target.canSignIn && !shared) || target.kind === 'agent') {
    throw fail('NOT_ALLOWED', 'Plugins change only the members who don’t sign in');
  }

  if (target.plugin !== caller('plugin').plugin) assertNotBot(target);

  return fn(target);
};

export const assertNotBot = (target: UserRow) => {
  if (target.kind === 'bot')
    throw fail(
      'NOT_ALLOWED',
      `${target.fullName ?? 'This bot'} belongs to the ${target.plugin ?? ''} plugin: only it changes the bot`,
    );
};
